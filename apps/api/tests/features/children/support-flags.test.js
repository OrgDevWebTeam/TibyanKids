import { confirmed } from "../../helpers/adminConfirmation.js";
import { it, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  makeStaff,
  createChild,
} from "../../helpers/api.js";
import User from "../../../src/features/accounts/models/User.js";
import SupportFlag from "../../../src/features/children/models/SupportFlag.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
await startTestApp();
after(stopTestApp);
const admin = await makeStaff("platform_admin");
const owner = await makeStaff("platform_admin");
const teacher = await makeStaff("teacher");
const parent = await registerParent();
const password = "Password123!";
await User.updateOne({ _id: admin.id }, { passwordHash: await bcrypt.hash(password, 4) });
await User.updateOne({ _id: teacher.id }, { name: "Mona" });
const base = "/admin/support-flags";
const read = (path, who = admin) => api(path, { token: who.token });
const request = (path, body, method = "POST", who = admin) =>
  api(base + path, { method, body, token: who.token });
const data = {
  targetType: "User",
  targetIds: [teacher.id],
  priority: "medium",
  reason: "Check access",
  description: "Private description",
};
// Assigned to the admin who sends the requests, so they may handle it
const mine = { ...data, owner: admin.id };
const create = async (input = data) => {
  const r = await request("", input);
  assert.equal(r.status, 201);
  return r.json.flags[0].id;
};
beforeEach(async () => {
  await SupportFlag.deleteMany({});
});
it("validates targets, owner, text and atomic bulk creation", async () => {
  for (const input of [
    { priority: "urgent" },
    { reason: " " },
    { description: " " },
    { status: "resolved" },
    { targetIds: [teacher.id, teacher.id] },
  ])
    assert.equal((await request("", { ...data, ...input })).status, 400);
  assert.equal((await request("", { ...data, owner: teacher.id })).status, 409);
  assert.equal(
    (await request("", { ...data, targetIds: [teacher.id, "0".repeat(24)] })).status,
    404,
  );
  assert.equal(await SupportFlag.countDocuments(), 0);
  const result = await request("", { ...data, targetIds: [teacher.id, parent.userId] });
  assert.equal(new Set(result.json.flags.map((f) => f.reference)).size, 2);
});
it("filters by name, literal reason, priority, owner and status, including scoped user counts", async () => {
  const id = await create();
  await create({
    ...data,
    reason: "Other",
    owner: owner.id,
    priority: "low",
    targetIds: [parent.userId],
  });
  assert.equal((await read(base + "?limit=1&page=2")).json.items.length, 1);
  assert.equal((await read(base + "?owner=" + owner.id + "&search=Other")).json.total, 1);
  assert.equal((await read(base + "?search=.*")).json.total, 0);
  assert.equal((await read(base + "?search=mona&owner=unassigned&priority=medium")).json.total, 1);
  assert.equal((await read("/admin/shell")).json.openFlags, 2);
  assert.equal((await read("/admin/dashboard?view=overview")).json.supportFlags, 2);
  const updated = await request(
    "/" + id,
    { version: 0, status: "in_progress", priority: "high", owner: owner.id },
    "PATCH",
    owner,
  );
  assert.equal(updated.status, 200);
  const page = (await read(base + "?status=in_progress")).json;
  assert.equal(page.items[0].priority, "high");
  assert.deepEqual(page.counts, { open: 1, in_progress: 1, resolved: 0, all: 2 });
  assert.equal((await read("/admin/shell")).json.openFlags, 1);
  assert.equal((await read("/admin/dashboard?view=overview")).json.supportFlags, 1);
  for (const [scope, account, status, flag] of [
    ["customers", parent.userId, "open"],
    ["staff", teacher.id, "in_progress", id],
  ]) {
    const users = "/admin/users?scope=" + scope + "&search=" + account + "&flag=";
    const [row] = (await read(users + status)).json.users;
    assert.equal(row.id, account);
    if (flag) assert.equal(row.flags[0]._id, flag);
    assert.equal((await read(users + "none")).json.total, 0);
  }
});
it("records every approved outcome without changing the target account", async () => {
  const before = await User.findById(teacher.id).lean();
  for (const outcome of [
    "password_changed",
    "account_recovered",
    "account_verified",
    "account_suspended",
    "issue_resolved",
    "no_further_action",
    "false_alarm",
    "other",
  ]) {
    const path = "/" + (await create(mine));
    const body = { version: 0, outcome };
    assert.equal((await request(path + "/resolve", body)).status, 400);
    assert.equal((await request(path + "/resolve", { ...body, note: "Confirmed" })).status, 200);
    const { resolution, history } = (await read(base + path)).json.flag;
    assert.equal(resolution.outcome, outcome);
    assert.equal(resolution.note, "Confirmed");
    assert.equal(resolution.by.id, admin.id);
    assert.ok(Date.parse(resolution.at));
    assert.equal(history.at(-1).at, resolution.at);
    assert.deepEqual(
      history.map((h) => h.status),
      ["open", "resolved"],
    );
  }
  assert.deepEqual(await User.findById(teacher.id).lean(), before);
});
it("keeps legacy resolution text and provenance readable", async () => {
  const id = await create();
  const flag = await SupportFlag.findById(id);
  const at = new Date();
  await SupportFlag.collection.updateOne(
    { _id: flag._id },
    {
      $set: {
        status: "resolved",
        resolution: { outcome: "Previously reviewed", note: "Original note", by: flag.creator, at },
      },
    },
  );
  const { resolution } = (await read(base + "/" + id)).json.flag;
  assert.equal(resolution.outcome, "Previously reviewed");
  assert.equal(resolution.note, "Original note");
  assert.equal(resolution.by.id, admin.id);
  assert.equal(resolution.at, at.toISOString());
});
it("requires a resolution and protects private notes and immutable history", async () => {
  const id = "/" + (await create(mine));
  const note = "Restricted note";
  assert.equal((await request(id + "/notes", { version: 0, text: note })).status, 200);
  for (const who of [
    teacher,
    parent,
    await makeStaff("reviewer"),
    await makeStaff("content_admin"),
  ]) {
    assert.equal((await read(base + id, who)).status, 403);
    assert.equal((await read(base, who)).status, 403);
    assert.equal(
      (await request(id + "/notes", { version: 1, text: note }, "POST", who)).status,
      403,
    );
  }
  assert.equal((await request(id, { status: "resolved", version: 1 }, "PATCH")).status, 400);
  for (const input of [
    { note: undefined },
    { note: " " },
    { outcome: "Fixed" },
    { outcome: "OTHER" },
    { outcome: " " },
    { outcome: undefined },
  ]) {
    assert.equal(
      (await request(id + "/resolve", { version: 1, note, outcome: "issue_resolved", ...input }))
        .status,
      400,
    );
  }
  assert.equal(
    (await request(id + "/resolve", { version: 1, note, outcome: "issue_resolved" })).status,
    200,
  );
  assert.equal(
    (await request(id + "/resolve", { version: 2, note, outcome: "other" })).status,
    409,
  );
  const detail = (await read(base + id)).json.flag;
  assert.equal(detail.resolution.by.id, admin.id);
  assert.equal(detail.notes[0].text, note);
  assert.equal(detail.history.length, 2);
  for (const source of [
    (await read(base)).json,
    await AuditEvent.find().lean(),
    (await read("/admin/users/" + teacher.id + "?scope=staff")).json,
  ]) {
    assert.ok(!JSON.stringify(source).includes(note));
    assert.ok(!JSON.stringify(source).includes(data.description));
  }
  assert.equal(
    await AuditEvent.countDocuments({ targetId: id.slice(1), action: "support_flag.resolved" }),
    1,
  );
});
it("rejects stale concurrent updates", async () => {
  const id = "/" + (await create(mine));
  const results = await Promise.all(
    ["one", "two"].map((text) => request(id + "/notes", { version: 0, text })),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await read(base + id)).json.flag.notes.length, 1);
});
it("is only about accounts, and an older flag about a child stays readable", async () => {
  const child = await createChild(parent.token);
  await api("/consents", {
    method: "POST",
    token: parent.token,
    body: { childId: child.id, status: "granted", policyVersion: "v1" },
  });
  assert.equal((await request("", { ...data, targetType: "Child" })).status, 400);
  assert.equal((await request("", { ...data, targetIds: [child.id] })).status, 404);
  assert.equal((await read("/admin/children?scope=support&search=" + child.id)).status, 400);
  const old = await SupportFlag.create({
    ...data,
    targetType: "Child",
    targetId: child.id,
    creator: admin.id,
  });
  const detail = (await read(base + "/" + old.id)).json;
  assert.deepEqual(Object.keys(detail.flag.target).sort(), ["name", "type"]);
  assert.equal((await read("/admin/users?scope=customers&search=" + child.id)).json.total, 0);
});
it("is handled only by the assigned admin", async () => {
  const id = "/" + (await create());
  const note = { text: "note" };
  const done = { outcome: "other", note: "Done" };
  const refused = async (result, error) => {
    const { status, json } = await result;
    assert.deepEqual([status, json.error], [403, error]);
  };
  // Without an owner it can only be assigned
  await refused(request(id + "/notes", { version: 0, ...note }), "not_assigned");
  await refused(request(id + "/resolve", { version: 0, ...done }), "not_assigned");
  await refused(request(id, { version: 0, status: "in_progress" }, "PATCH"), "not_assigned");
  await refused(
    request(id, { version: 0, owner: owner.id, priority: "low" }, "PATCH"),
    "not_assigned",
  );
  assert.equal((await request(id, { version: 0, owner: owner.id }, "PATCH")).status, 200);

  await refused(request(id + "/notes", { version: 1, ...note }), "not_owner");
  await refused(request(id + "/resolve", { version: 1, ...done }), "not_owner");
  for (const change of [{ priority: "low" }, { owner: admin.id }, { owner: null }])
    await refused(request(id, { version: 1, ...change }, "PATCH"), "not_owner");
  assert.equal((await SupportFlag.findById(id.slice(1))).version, 1);

  // The owner works on it, then hands it over
  const mine = (path, body, method) => request(path, body, method, owner);
  assert.equal((await mine(id + "/notes", { version: 1, ...note })).status, 200);
  assert.equal(
    (await mine(id, { version: 2, status: "in_progress", owner: admin.id }, "PATCH")).status,
    200,
  );
  await refused(mine(id + "/notes", { version: 3, ...note }), "not_owner");
  assert.equal((await request(id + "/resolve", { version: 3, ...done })).status, 200);
});
it("is not stuck with an owner who is no longer an admin", async () => {
  const gone = await makeStaff("platform_admin");
  const id = "/" + (await create({ ...data, owner: gone.id }));
  assert.equal((await request(id, { version: 0, owner: admin.id }, "PATCH")).status, 403);
  await User.updateOne({ _id: gone.id }, { status: "deactivated" });
  const take = { version: 0, owner: admin.id, status: "in_progress" };
  assert.equal((await request(id, take, "PATCH")).status, 200);
});
it("retains the open flag on protected account suspension and rejects suspended owners", async () => {
  const id = await create();
  const suspend = (target, secret) =>
    confirmed("/admin/users/" + target + "/suspend", {
      method: "POST",
      token: admin.token,
      body: { reason: "security", password: secret },
    });
  assert.notEqual((await suspend(teacher.id, "wrong")).status, 200);
  assert.equal((await suspend(teacher.id, password)).status, 200);
  const flag = (await read(base + "/" + id)).json.flag;
  assert.equal(flag.target.status, "suspended");
  assert.equal(flag.status, "open");
  assert.equal((await suspend(owner.id, password)).status, 200);
  assert.equal((await request("/" + id, { version: 0, owner: owner.id }, "PATCH")).status, 409);
});
