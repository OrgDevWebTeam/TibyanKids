import { confirmed, start } from "../../helpers/adminConfirmation.js";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import User from "../../../src/features/accounts/models/User.js";
import Payment from "../../../src/features/billing/models/Payment.js";
import mongoose from "mongoose";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";

// Loaded after the test helper, because the audit code reads the settings the helper sets.
const { recordAudit } = await import("../../../src/shared/security/audit.js");

const password = "Test-only-audit";
async function download(url, { token, credential = password } = {}) {
  const [path, query] = url.split("?");
  const ctx = await start(path, token, Object.fromEntries(new URLSearchParams(query)));
  const res = await fetch(apiUrl(path), {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: "Bearer " + token } : {}),
    },
    body: JSON.stringify({
      password: credential,
      confirmationId: ctx.json.confirmationId,
      ...Object.fromEntries(new URLSearchParams(query)),
    }),
  });
  return { status: res.status, headers: res.headers, text: await res.text() };
}
const PATH = "/admin/audit-events";
const ALLOWED_FIELDS = [
  "_id",
  "actorId",
  "actorRole",
  "targetType",
  "targetId",
  "action",
  "result",
  "meta",
  "createdAt",
  "actorName",
  "targetName",
  "targetRole",
  "category",
  "risk",
];

describe("admin audit view (FR-ADM-002)", () => {
  let platformAdmin;
  let contentAdmin;
  let parent;
  const actor = { _id: new mongoose.Types.ObjectId(), role: "parent" };

  before(async () => {
    await startTestApp();
    platformAdmin = await makeStaff("platform_admin");
    await User.updateOne(
      { _id: platformAdmin.id },
      { passwordHash: await bcrypt.hash(password, 4) },
    );
    contentAdmin = await makeStaff("content_admin");
    parent = await registerParent();

    // 24 events of two kinds, written one after the other
    for (let i = 0; i < 24; i += 1) {
      await recordAudit({
        actor,
        action: i % 2 === 0 ? "consent.granted" : "consent.withdrawn",
        target: { type: "Child", id: new mongoose.Types.ObjectId() },
      });
    }
  });
  after(stopTestApp);

  it("refuses anonymous users, parents and other staff, and logs the refusals", async () => {
    assert.equal((await api(PATH)).status, 401);
    assert.equal((await api(PATH, { token: parent.token })).status, 403);
    assert.equal((await api(PATH, { token: contentAdmin.token })).status, 403);

    const denied = await AuditEvent.find({ action: "access.denied", actorId: parent.userId });
    assert.equal(denied.length, 1);
  });

  it("shows a platform admin the events, newest first, with the allowed fields only", async () => {
    const res = await api(`${PATH}?limit=10`, { token: platformAdmin.token });
    assert.equal(res.status, 200);
    assert.equal(res.json.items.length, 10);
    assert.equal(res.json.page, 1);
    assert.ok(res.json.total >= 24);
    assert.equal(res.json.pages, Math.ceil(res.json.total / 10));

    const times = res.json.items.map((item) => new Date(item.createdAt).getTime());
    for (let i = 1; i < times.length; i += 1) assert.ok(times[i - 1] >= times[i]);

    for (const item of res.json.items) {
      for (const key of Object.keys(item)) {
        assert.ok(ALLOWED_FIELDS.includes(key), `unexpected field ${key}`);
      }
    }
  });

  it("paginates without repeating events", async () => {
    const one = await api(`${PATH}?limit=10&page=1`, { token: platformAdmin.token });
    const two = await api(`${PATH}?limit=10&page=2`, { token: platformAdmin.token });
    const ids = [...one.json.items, ...two.json.items].map((item) => item._id);

    assert.equal(two.json.page, 2);
    assert.equal(new Set(ids).size, 20);
  });

  it("filters by action, actor, result and dates", async () => {
    const withdrawn = await api(`${PATH}?action=consent.withdrawn&limit=100`, {
      token: platformAdmin.token,
    });
    assert.equal(withdrawn.json.total, 12);
    assert.ok(withdrawn.json.items.every((item) => item.action === "consent.withdrawn"));

    const byActor = await api(`${PATH}?actorId=${actor._id}&limit=100`, {
      token: platformAdmin.token,
    });
    assert.equal(byActor.json.total, 24);

    // The parent's refused request above is visible to the admin
    const denied = await api(`${PATH}?result=denied&actorId=${parent.userId}`, {
      token: platformAdmin.token,
    });
    assert.equal(denied.json.total, 1);
    assert.equal(denied.json.items[0].action, "access.denied");

    const future = await api(`${PATH}?from=2999-01-01`, { token: platformAdmin.token });
    assert.equal(future.json.total, 0);
    const past = await api(`${PATH}?to=2000-01-01`, { token: platformAdmin.token });
    assert.equal(past.json.total, 0);
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const range = await api(`${PATH}?from=${today}&to=${tomorrow}&actorId=${actor._id}`, {
      token: platformAdmin.token,
    });
    assert.equal(range.json.total, 24);
  });

  it("refuses invalid filters and pagination", async () => {
    const bad = [
      "limit=1000",
      "limit=0",
      "page=0",
      "page=abc",
      "action=not.an.action",
      "result=maybe",
      "actorId=not-an-id",
      "targetId=123",
      "role=king",
      "risk=huge",
      "category=other",
      "q=a",
      `q=${"a".repeat(101)}`,
      "from=yesterday",
      "from=2026-02-30",
      "from=2026-12-01&to=2026-11-01",
      "unknown=1",
    ];
    for (const query of bad) {
      const res = await api(`${PATH}?${query}`, { token: platformAdmin.token });
      assert.equal(res.status, 400, `${query} should be refused`);
    }
  });

  it("searches by the id of the event, its actor or its target", async () => {
    const target = new mongoose.Types.ObjectId();
    const event = await recordAudit({
      actor: { _id: new mongoose.Types.ObjectId(), role: "teacher" },
      action: "lesson.joined",
      target: { type: "Booking", id: target },
    });

    const byEvent = await api(`${PATH}?q=${event._id}`, { token: platformAdmin.token });
    assert.equal(byEvent.json.total, 1);
    assert.equal(byEvent.json.items[0]._id, String(event._id));

    const byActor = await api(`${PATH}?q=${actor._id}&limit=100`, { token: platformAdmin.token });
    assert.equal(byActor.json.total, 24);

    const byTarget = await api(`${PATH}?q=${target}`, { token: platformAdmin.token });
    assert.equal(byTarget.json.total, 1);
    assert.equal(byTarget.json.items[0].targetId, String(target));
  });

  it("searches by letters of the name or email of the account that acted or was acted on", async () => {
    const { default: User } = await import("../../../src/features/accounts/models/User.js");
    const named = await User.create({
      name: "Zainab Q. (test)",
      email: "zainab.audit@test.com",
      passwordHash: "not-a-real-hash",
      role: "reviewer",
    });
    await recordAudit({ actor: named, action: "content.approved" });
    await recordAudit({
      actor: { _id: new mongoose.Types.ObjectId(), role: "platform_admin" },
      action: "user.suspended",
      target: { type: "User", id: named._id },
    });

    const byName = await api(`${PATH}?q=${encodeURIComponent("zainab q. (")}`, {
      token: platformAdmin.token,
    });
    assert.equal(byName.status, 200);
    assert.equal(byName.json.total, 2);

    const byEmail = await api(`${PATH}?q=zainab.audit&action=content.approved`, {
      token: platformAdmin.token,
    });
    assert.equal(byEmail.json.total, 1);

    // Signs that mean something in a pattern are only letters
    const signs = await api(`${PATH}?q=${encodeURIComponent(".*")}`, {
      token: platformAdmin.token,
    });
    assert.equal(signs.json.total, 0);
  });

  it("filters by the actor's role", async () => {
    const res = await api(`${PATH}?role=parent&action=consent.granted&limit=100`, {
      token: platformAdmin.token,
    });
    assert.equal(res.json.total, 12);
    assert.ok(res.json.items.every((item) => item.actorRole === "parent"));

    const none = await api(`${PATH}?role=child`, { token: platformAdmin.token });
    assert.equal(none.json.total, 0);
  });

  it("names the actor, but never gives a parent's name to their child's events", async () => {
    await recordAudit({
      actor: { _id: new mongoose.Types.ObjectId(parent.userId), role: "child" },
      action: "child.signed_in",
    });

    const res = await api(`${PATH}?actorId=${parent.userId}`, { token: platformAdmin.token });
    const denied = res.json.items.find((item) => item.action === "access.denied");
    const signedIn = res.json.items.find((item) => item.action === "child.signed_in");
    assert.match(denied.actorName, /^Parent \d+$/);
    assert.equal(signedIn.actorName, null);

    // An actor whose account no longer exists has no name
    const gone = await api(`${PATH}?actorId=${actor._id}&limit=1`, { token: platformAdmin.token });
    assert.equal(gone.json.items[0].actorName, null);
  });

  it("filters by risk and by area, alone and together with an action", async () => {
    const target = { type: "User", id: new mongoose.Types.ObjectId() };
    const admin = { _id: new mongoose.Types.ObjectId(), role: "platform_admin" };
    for (const action of ["role.changed", "user.invite_resent", "coupon.created", "news.tested"])
      await recordAudit({ actor: admin, action, target });
    const found = async (query) => {
      const { json } = await api(`${PATH}?actorId=${admin._id}&${query}`, {
        token: platformAdmin.token,
      });
      return json.items.map((item) => item.action).sort();
    };
    assert.deepEqual(await found("risk=high"), ["coupon.created", "role.changed"]);
    assert.deepEqual(await found("category=accounts"), ["role.changed", "user.invite_resent"]);
    assert.deepEqual(await found("category=accounts&risk=high"), ["role.changed"]);
    assert.deepEqual(await found("risk=low&action=role.changed"), []);
    assert.deepEqual(await found("risk=high&action=role.changed"), ["role.changed"]);
    const { json } = await api(`${PATH}?actorId=${admin._id}&action=coupon.created`, {
      token: platformAdmin.token,
    });
    assert.deepEqual([json.items[0].category, json.items[0].risk], ["payments", "high"]);
  });

  it("names the target, a child only by their parent, and finds a parent's children", async () => {
    const child = await createChild(parent.token);
    const teacher = await makeStaff("teacher");
    await User.updateOne({ _id: teacher.id }, { $set: { name: "Omar Nasser" } });
    await User.updateOne({ _id: parent.userId }, { $set: { name: "Layla Unique" } });
    const admin = { _id: new mongoose.Types.ObjectId(), role: "platform_admin" };
    const gone = new mongoose.Types.ObjectId();
    for (const [type, id] of [
      ["User", teacher.id],
      ["Child", child._id],
      ["User", gone],
    ])
      await recordAudit({ actor: admin, action: "child.data_accessed", target: { type, id } });
    const { json } = await api(`${PATH}?actorId=${admin._id}`, { token: platformAdmin.token });
    assert.deepEqual(
      json.items.map(({ targetName, targetRole }) => [targetName, targetRole]).reverse(),
      [
        ["Omar Nasser", "teacher"],
        ["Layla Unique", null],
        [null, null],
      ],
    );
    assert.doesNotMatch(JSON.stringify(json), new RegExp(child.name));
    const search = await api(`${PATH}?q=layla unique&action=child.data_accessed`, {
      token: platformAdmin.token,
    });
    assert.deepEqual(
      search.json.items.map((item) => item.targetId),
      [String(child._id)],
    );
  });

  it("says where someone was refused, and never what was typed", async () => {
    const actor = { _id: new mongoose.Types.ObjectId(), role: "parent" };
    const reasons = [
      "POST /api/v1/content",
      "wrong password: POST /api/v1/admin (locked)",
      "Secret",
    ];
    for (const reason of reasons)
      await recordAudit({ actor, action: "access.denied", result: "denied", meta: { reason } });
    const { json } = await api(`${PATH}?actorId=${actor._id}`, { token: platformAdmin.token });
    assert.deepEqual(json.items.map((item) => item.meta).reverse(), [
      { reason: "not_permitted", route: "POST /api/v1/content" },
      { reason: "wrong_password", route: "POST /api/v1/admin" },
      {},
    ]);
  });

  it("is read-only: nothing can create, change or delete an event", async () => {
    const id = (await AuditEvent.findOne())._id;
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      for (const path of [PATH, `${PATH}/${id}`]) {
        const res = await api(path, { method, token: platformAdmin.token, body: {} });
        assert.equal(res.status, 404, `${method} ${path} should not exist`);
      }
    }
    assert.ok(await AuditEvent.findById(id));
  });

  describe("export (CSV)", () => {
    const EXPORT = `${PATH}/export`;
    const HEADER =
      "createdAt,action,result,actorId,actorRole,targetType,targetId,meta,category,risk";

    it("is only for a platform admin", async () => {
      const url = `${EXPORT}?reason=other`;
      assert.equal((await download(url)).status, 401);
      assert.equal((await download(url, { token: parent.token })).status, 403);
      assert.equal((await download(url, { token: contentAdmin.token })).status, 403);
    });

    it("downloads the filtered events as a CSV file", async () => {
      const res = await download(`${EXPORT}?action=consent.withdrawn&reason=regular_check`, {
        token: platformAdmin.token,
      });
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type"), /^text\/csv/);
      assert.match(res.headers.get("content-disposition"), /^attachment; filename="audit-events-/);
      assert.equal(res.headers.get("cache-control"), "no-store");
      assert.equal(res.headers.get("x-export-truncated"), "false");

      const lines = res.text.trim().split("\r\n");
      assert.equal(lines[0], HEADER);
      assert.equal(lines.length - 1, 12);
      assert.ok(lines.slice(1).every((line) => line.includes(",consent.withdrawn,")));
    });

    it("downloads the same events as a JSON file, without names", async () => {
      const res = await download(
        `${EXPORT}?action=consent.withdrawn&format=json&reason=legal_request`,
        {
          token: platformAdmin.token,
        },
      );
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type"), /^application\/json/);
      assert.match(res.headers.get("content-disposition"), /\.json"$/);
      assert.equal(res.headers.get("cache-control"), "no-store");

      const body = JSON.parse(res.text);
      assert.equal(body.truncated, false);
      assert.equal(body.items.length, 12);
      assert.deepEqual(Object.keys(body.items[0]), HEADER.split(","));
      assert.ok(body.items.every((item) => item.action === "consent.withdrawn"));

      const [event] = await AuditEvent.find({ action: "audit.exported" })
        .sort({ createdAt: -1 })
        .limit(1);
      assert.equal(event.meta.reason, "legal_request; json; filters: action");
    });

    it("writes an audit.exported event, with the filter names and no values", async () => {
      const before = await AuditEvent.countDocuments({ action: "audit.exported" });
      await download(`${EXPORT}?action=consent.granted&result=success&reason=incident`, {
        token: platformAdmin.token,
      });

      const events = await AuditEvent.find({ action: "audit.exported" }).sort({ createdAt: -1 });
      assert.equal(events.length, before + 1);
      assert.equal(String(events[0].actorId), platformAdmin.id);
      assert.equal(events[0].meta.reason, "incident; csv; filters: action,result");
    });

    it("refuses invalid filters, and pagination parameters", async () => {
      for (const query of [
        "reason=other&action=nope",
        "reason=other&limit=5",
        "reason=other&page=2",
        "reason=other&from=2026-12-01&to=2026-11-01",
        "reason=other&format=xml",
        "action=consent.granted",
        "reason=because",
      ]) {
        const res = await download(`${EXPORT}?${query}`, { token: platformAdmin.token });
        assert.equal(res.status, 400, `${query} should be refused`);
      }
    });

    it("keeps a spreadsheet from running a cell that starts like a formula", async () => {
      await recordAudit({
        actor: { _id: new mongoose.Types.ObjectId(), role: "=SUM(1+1)" },
        action: "content.archived",
        target: { type: "Content", id: new mongoose.Types.ObjectId() },
      });
      const res = await download(`${EXPORT}?action=content.archived&reason=other`, {
        token: platformAdmin.token,
      });
      assert.ok(res.text.includes(",'=SUM(1+1),"));
      assert.ok(!res.text.includes(",=SUM(1+1),"));
    });

    it("stops at 5000 rows and says so", async () => {
      const base = {
        action: "user.suspended",
        result: "success",
        actorRole: "platform_admin",
        targetType: "User",
      };
      await AuditEvent.insertMany(Array.from({ length: 5001 }, () => ({ ...base })));

      const res = await download(`${EXPORT}?action=user.suspended&reason=other`, {
        token: platformAdmin.token,
      });
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("x-export-truncated"), "true");
      assert.match(res.headers.get("access-control-expose-headers"), /X-Export-Truncated/i);
      assert.match(res.headers.get("content-disposition"), /-truncated\.csv/);
      const json = await download(EXPORT + "?action=user.suspended&reason=other&format=json", {
        token: platformAdmin.token,
      });
      assert.equal(json.headers.get("cache-control"), "no-store");
      assert.equal(json.headers.get("x-export-truncated"), "true");
      assert.match(json.headers.get("content-disposition"), /-truncated\.json/);
      const body = JSON.parse(json.text);
      assert.equal(body.truncated, true);
      assert.equal(body.items.length, 5000);
      assert.equal(res.text.trim().split("\r\n").length, 5001); // the header and 5000 rows
    });
  });

  it("never attaches files for denied exports or includes credentials or protected notes", async () => {
    const token = platformAdmin.token;
    const secret = "private resolution marker";
    const invalid = "rejected password marker";
    const { insertedId } = await AuditEvent.collection.insertOne({
      action: "support_flag.resolved",
      targetType: "SupportFlag",
      createdAt: new Date(),
      result: "success",
      meta: { note: secret, resolution: { note: secret }, reason: secret, password },
    });
    for (const format of ["csv", "json"]) {
      const path = PATH + "/export?reason=incident&eventId=" + insertedId + "&format=" + format;
      const count = await AuditEvent.countDocuments({ action: "audit.exported" });
      for (const [options, status] of [
        [{}, 401],
        [{ token: parent.token }, 403],
        [{ token, credential: invalid }, 403],
      ]) {
        const denied = await download(path, options);
        assert.equal(denied.status, status);
        assert.equal(denied.headers.has("content-disposition"), false);
        assert.equal(denied.headers.has("x-export-truncated"), false);
        assert.ok(!denied.text.includes(invalid));
      }
      assert.equal(await AuditEvent.countDocuments({ action: "audit.exported" }), count);
      const file = await download(path, { token });
      assert.equal(file.status, 200);
      assert.equal(file.headers.get("cache-control"), "no-store");
      assert.ok(file.text.includes("support_flag.resolved"));
      const logs = JSON.stringify(
        await AuditEvent.find({ action: { $in: ["audit.exported", "access.denied"] } })
          .select("meta")
          .lean(),
      );
      for (const marker of [secret, invalid, password])
        assert.ok(!file.text.includes(marker) && !logs.includes(marker));
    }
  });
  it("keeps historical roles and limits detail metadata for both viewing and export", async () => {
    const token = platformAdmin.token;
    const { insertedId } = await AuditEvent.collection.insertOne({
      actorId: new mongoose.Types.ObjectId(contentAdmin.id),
      actorRole: "teacher",
      action: "support_flag.noted",
      result: "success",
      createdAt: new Date(),
      meta: {
        note: "private case",
        reason: "private case",
        field: "private case",
        requestId: "req-123",
      },
    });
    const query = "eventId=" + insertedId;
    const response = await api(PATH + "?role=teacher&" + query, { token });
    assert.equal(response.json.total, 1);
    assert.deepEqual(response.json.items[0].meta, { requestId: "req-123" });
    assert.equal((await api(PATH + "?role=content_admin&" + query, { token })).json.total, 0);
    const url = PATH + "/export";
    assert.equal((await api(url + "?reason=incident", { token })).status, 404);
    assert.equal(
      (await api(url, { method: "POST", token, body: { reason: "incident" } })).status,
      400,
    );
    assert.equal(
      (
        await confirmed(url, {
          method: "POST",
          token,
          body: { password: "bad", reason: "incident" },
        })
      ).status,
      403,
    );
    const result = await download(url + "?reason=incident&format=json&" + query, { token });
    assert.equal(JSON.parse(result.text).items.length, 1);
    assert.ok(!result.text.includes("private case"));
  });
  it("restricts payment snapshots, validates filters and sorts timestamp ties", async () => {
    const token = platformAdmin.token;
    const path = PATH + "/payments";
    const row = {
      createdAt: new Date(),
      kind: "renewal",
      status: "paid",
      amountCents: 1234,
      currency: "USD",
      plan: { key: "test", trackList: ["private"] },
      billedTo: { name: "private" },
      captureId: "private",
      familyId: new mongoose.Types.ObjectId(),
    };
    const ids = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
    await Payment.collection.insertMany(
      ids.map((_id) => ({ ...row, _id, requestKey: String(_id) })),
    );
    assert.equal((await api(path, { token: contentAdmin.token })).status, 403);
    for (const query of ["state=unknown", "kind=bad", "limit=101", "from=2026-01-02&to=2026-01-01"])
      assert.equal((await api(path + "?" + query, { token })).status, 400);
    for (const page of [1, 2]) {
      const res = await api(path + "?state=paid&kind=renewal&limit=1&page=" + page, { token });
      assert.equal(res.json.total, 2);
      assert.deepEqual(res.json.items, [
        {
          _id: String(ids[2 - page]),
          createdAt: row.createdAt.toISOString(),
          kind: "renewal",
          status: "paid",
          amountCents: 1234,
          currency: "USD",
          plan: { key: "test", name: { en: "test", ar: "test" } },
        },
      ]);
    }
    assert.equal((await api(path + "?state=failed", { token })).json.total, 0);
  });
});
