// The platform admin's Users page (FR-ADM-001): find accounts, suspend them and open them again
import { confirmed, start } from "../../helpers/adminConfirmation.js";
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Family from "../../../src/features/accounts/models/Family.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherProfile from "../../../src/features/teaching/models/TeacherProfile.js";
import User from "../../../src/features/accounts/models/User.js";

const PASSWORD = "Password123!";

describe("admin users (FR-ADM-001)", () => {
  let admin;
  let parent;
  let teacher;
  let child;
  let passwordHash;

  before(async () => {
    await startTestApp();
    passwordHash = await bcrypt.hash(PASSWORD, 4);
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [User, Family, Child, TeacherAssignment]) {
      await Model.collection.deleteMany({});
    }
    admin = await makeAdmin();
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await createChild(parent.token);
    await consent("granted");
    await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: child.id },
    });
    await AuditEvent.collection.deleteMany({});
  });

  async function makeAdmin() {
    const made = await makeStaff("platform_admin");
    await User.updateOne({ _id: made.id }, { $set: { passwordHash } });
    return made;
  }
  const consent = (status) =>
    api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status, policyVersion: "v1" },
    });
  it("binds one use to the administrator, target and values, including across restarts", async () => {
    const { start } = await import("../../helpers/adminConfirmation.js");
    const { AdminConfirmation } =
      await import("../../../src/features/admin/models/AdminConfirmation.js");
    const path = "/admin/users/" + teacher.id + "/suspend";
    const issue = async () =>
      (await start(path, admin.token, { reason: "security" })).json.confirmationId;
    const apply = (
      confirmationId,
      token = admin.token,
      route = path,
      reason = "security",
      password = PASSWORD,
    ) => api(route, { method: "POST", token, body: { password, confirmationId, reason } });
    const id = await issue();
    const { signToken } = await import("../../../src/shared/security/token.js");
    const secondSession = signToken(await User.findById(admin.id));
    assert.notEqual(secondSession, admin.token);
    assert.equal((await apply(id, secondSession)).status, 409);
    assert.equal((await start(path, undefined, { reason: "security" })).status, 401);
    assert.equal((await start(path, teacher.token, { reason: "security" })).status, 403);
    assert.equal(
      (
        await api(path.replace("suspend", "reactivate"), {
          method: "POST",
          token: admin.token,
          body: { password: PASSWORD, confirmationId: id },
        })
      ).json.error,
      "confirmation_expired",
    );
    assert.equal((await apply(undefined)).status, 409);
    assert.equal((await apply(id, (await makeAdmin()).token)).status, 409);
    assert.equal((await apply(id, admin.token, path.replace(teacher.id, parent.id))).status, 409);
    assert.equal((await apply(id, admin.token, path, "other")).status, 409);
    assert.equal((await apply(id, admin.token, path, "security", "incorrect")).json.remaining, 9);
    await AdminConfirmation.updateMany({}, { $set: { expiresAt: new Date(0) } });
    assert.equal((await apply(id)).json.error, "confirmation_expired");
    const fresh = await issue();
    assert.equal(
      (await apply(fresh, admin.token, path, "security", "incorrect")).json.remaining,
      8,
    );
    const results = await Promise.all([apply(fresh), apply(fresh)]);
    assert.deepEqual(results.map((x) => x.status).sort(), [200, 409]);
    assert.equal((await apply(fresh)).status, 409);
    const event = await AuditEvent.findOne({ action: "user.suspended" }).lean();
    assert.ok(event.passwordConfirmedAt);
    for (const secret of [id, fresh, PASSWORD, "incorrect"])
      assert.ok(!JSON.stringify(event).includes(secret));
  });
  it("respects current administrator token version and rejects previous sessions", async () => {
    const { signToken } = await import("../../../src/shared/security/token.js");
    const current = await User.findByIdAndUpdate(
      admin.id,
      { $inc: { tokenVersion: 1 } },
      { new: true },
    );
    assert.equal((await suspend(teacher.id)).status, 401);
    assert.equal((await suspend(teacher.id, {}, { token: signToken(current) })).status, 200);
  });
  it("requires a confirmation on every protected endpoint even with a valid password", async () => {
    const user = "/admin/users/" + teacher.id;
    for (const [path, method, values] of [
      [
        "/admin/users",
        "POST",
        { name: "Test Teacher", email: "example@example.org", role: "teacher" },
      ],
      [user + "/role", "PATCH", { fromRole: "teacher", role: "reviewer" }],
      [user + "/suspend", "POST", { reason: "security" }],
      [user + "/deactivate", "POST", { reason: "security" }],
      [user + "/reactivate", "POST", {}],
      ["/admin/users/export", "POST", { ids: [teacher.id], content: "details", reason: "other" }],
      ["/admin/audit-events/export", "POST", { reason: "incident", format: "csv" }],
    ]) {
      const result = await api(path, {
        method,
        token: admin.token,
        body: { ...values, password: PASSWORD },
      });
      assert.equal(result.status, 409, path);
      assert.equal(result.json.error, "confirmation_expired", path);
    }
  });
  it("rechecks admin access after issue and uses TTL indexes for cleanup", async () => {
    const { start } = await import("../../helpers/adminConfirmation.js");
    const { AdminConfirmation, AdminAttempts } =
      await import("../../../src/features/admin/models/AdminConfirmation.js");
    const path = "/admin/users/" + teacher.id + "/suspend";
    for (const [change, status] of [
      [{ status: "suspended" }, 401],
      [{ role: "reviewer" }, 403],
      [{ tokenVersion: 1 }, 401],
    ]) {
      const actor = await makeAdmin();
      const ctx = await start(path, actor.token, { reason: "security" });
      assert.equal(ctx.status, 201);
      await User.updateOne({ _id: actor.id }, { $set: change });
      const response = await api(path, {
        method: "POST",
        token: actor.token,
        body: { reason: "security", password: PASSWORD, confirmationId: ctx.json.confirmationId },
      });
      assert.equal(response.status, status);
      assert.equal(await statusOf(teacher.id), "active");
    }
    for (const model of [AdminConfirmation, AdminAttempts]) {
      await model.init();
      const indexes = await model.collection.indexes();
      assert.ok(
        indexes.some((index) => index.key.expiresAt === 1 && index.expireAfterSeconds === 0),
      );
    }
  });
  const list = (query = "", who = admin) => api(`/admin/users${query}`, { token: who.token });
  const one = (id, who = admin) => api(`/admin/users/${id}`, { token: who.token });
  const suspend = (id, body = {}, who = admin) =>
    confirmed(`/admin/users/${id}/suspend`, {
      method: "POST",
      token: who.token,
      body: { reason: "security", password: PASSWORD, ...body },
    });
  const deactivate = (id, body = {}, who = admin) =>
    confirmed(`/admin/users/${id}/deactivate`, {
      method: "POST",
      token: who.token,
      body: { reason: "left_the_team", password: PASSWORD, ...body },
    });
  const reactivate = (id, body = {}, who = admin) =>
    confirmed(`/admin/users/${id}/reactivate`, {
      method: "POST",
      token: who.token,
      body: { password: PASSWORD, ...body },
    });
  const login = (email) =>
    api("/auth/login", { method: "POST", body: { email, password: PASSWORD } });
  const statusOf = async (id) => (await User.findById(id).lean()).status;

  it("lists parents only in Customers, while the dashboard counts every account", async () => {
    const path = "?scope=customers";
    await makeStaff("content_admin");
    await makeStaff("reviewer");
    const excluded = await makeStaff("child");
    await User.updateOne({ _id: excluded.id }, { $set: { status: "suspended" } });
    const waiting = await registerParent({ verified: false });
    await suspend(teacher.id);
    const { json } = await list(path + "&limit=1&page=2");
    assert.deepEqual(
      [json.accounts, json.total, json.needAttention, json.pages, json.users.length],
      [2, 2, 1, 2, 1],
    );
    const all = (await list(path)).json;
    assert.deepEqual(
      all.users.map((u) => u.id),
      [waiting.userId, parent.userId],
    );
    assert.doesNotMatch(JSON.stringify(all), /password|tokenVersion|familyId|childId/);
    assert.equal((await list(path + "&search=" + teacher.id)).json.total, 0);
    assert.equal((await list(path + "&search=" + parent.userId)).json.total, 1);
    const dashboard = await api("/admin/dashboard?view=overview", { token: admin.token });
    // The suspended teacher too
    assert.equal(dashboard.json.needAttention.total, 2);
    assert.equal((await list(path + "&role=teacher")).status, 400);
    assert.equal((await list(path + "&extra=x")).status, 400);
    assert.equal((await list(path, teacher)).status, 401);
    assert.equal((await list(path, parent)).status, 403);
  });

  describe("the list", () => {
    it("gives the accounts with their email, role and status, newest first", async () => {
      const { status, json } = await list();
      assert.equal(status, 200);
      assert.deepEqual([json.total, json.page, json.pages], [3, 1, 1]);
      assert.deepEqual(
        json.users.map((user) => user.id),
        [parent.userId, teacher.id, admin.id],
      );
      const { joinedAt, lastActiveAt, ...user } = json.users[0];
      assert.ok(joinedAt);
      assert.ok(lastActiveAt);
      assert.deepEqual(user, {
        id: parent.userId,
        name: (await User.findById(parent.userId)).name,
        email: parent.email,
        role: "parent",
        status: "active",
      });
      assert.doesNotMatch(JSON.stringify(json), /hash|token|preferences|Sara/i);
    });

    it("finds by a part of the name or the email, or by the id", async () => {
      await User.updateOne({ _id: teacher.id }, { $set: { name: "مريم Haddad" } });
      const found = async (text) =>
        (await list(`?search=${encodeURIComponent(text)}`)).json.users.map((user) => user.id);
      assert.deepEqual(await found("haDD"), [teacher.id]);
      assert.deepEqual(await found("مريم"), [teacher.id]);
      assert.deepEqual(await found(parent.email.toUpperCase()), [parent.userId]);
      assert.deepEqual(await found(teacher.id), [teacher.id]);
      // A sign is only itself, never a pattern
      assert.deepEqual(await found(".*"), []);
      assert.deepEqual(await found("(a+)+$"), []);
    });

    it("filters by role and status together, in pages", async () => {
      const waiting = await registerParent({ verified: false });
      const ids = async (query) => (await list(query)).json.users.map((user) => user.id);
      assert.deepEqual(await ids("?role=parent"), [waiting.userId, parent.userId]);
      assert.deepEqual(await ids("?status=pending"), [waiting.userId]);
      assert.deepEqual(await ids("?role=parent&status=active"), [parent.userId]);
      assert.equal((await suspend(parent.userId)).status, 200);
      assert.deepEqual(await ids("?status=suspended"), [parent.userId]);
      assert.deepEqual(await ids("?role=parent&status=active"), []);

      const second = (await list("?limit=2&page=2")).json;
      assert.deepEqual([second.total, second.pages, second.users.length], [4, 2, 2]);
    });

    it("refuses anything else in the query", async () => {
      for (const query of [
        "?role=owner",
        "?status=deleted",
        "?search=a",
        `?search=${"a".repeat(101)}`,
        "?search[$ne]=aa",
        "?role[$ne]=parent",
        "?limit=101",
        "?page=0",
        "?passwordHash=x",
      ]) {
        assert.equal((await list(query)).status, 400, query);
      }
    });
  });

  it("shows one account with how many children depend on it, and never who they are", async () => {
    const shown = (await one(teacher.id)).json.user;
    assert.deepEqual([shown.role, shown.status, shown.children], ["teacher", "active", 1]);
    const family = await one(parent.userId);
    assert.equal(family.json.user.children, 1);
    assert.doesNotMatch(JSON.stringify(family.json), /Sara/);
    assert.equal((await one(admin.id)).json.user.children, 0);
    assert.equal((await one("a".repeat(24))).status, 404);
    assert.equal((await one("not-an-id")).status, 404);
  });

  it("is for platform admins only", async () => {
    const others = [parent, teacher, await makeStaff("content_admin"), await makeStaff("reviewer")];
    for (const who of others) {
      assert.equal((await list("", who)).status, 403);
      assert.equal((await one(teacher.id, who)).status, 403);
      assert.equal((await suspend(teacher.id, {}, who)).status, 403);
      assert.equal((await reactivate(teacher.id, {}, who)).status, 403);
    }
    assert.equal((await list("", {})).status, 401);
    assert.equal(await statusOf(teacher.id), "active");
  });

  describe("suspending", () => {
    it("shuts the account out at once, and is written to the audit log", async () => {
      const res = await suspend(teacher.id, { reason: "shared_login" });
      assert.equal(res.status, 200);
      assert.equal(res.json.user.status, "suspended");
      assert.equal((await api("/teacher/children", { token: teacher.token })).status, 401);

      const events = await AuditEvent.find({ action: "user.suspended" }).lean();
      assert.equal(events.length, 1);
      assert.equal(String(events[0].actorId), admin.id);
      assert.equal(String(events[0].targetId), teacher.id);
      assert.equal(events[0].targetType, "User");
      assert.deepEqual(events[0].meta, { reason: "shared_login" });
      assert.doesNotMatch(JSON.stringify(await AuditEvent.find().lean()), /Password123|@test/);
    });

    it("closes a parent's family, so the teacher no longer sees the child", async () => {
      const seen = async () =>
        (await api("/teacher/children", { token: teacher.token })).json.children.length;
      assert.equal(await seen(), 1);
      assert.equal((await suspend(parent.userId)).status, 200);
      assert.equal(await seen(), 0);
      assert.equal((await login(parent.email)).status, 403);
      // Nothing is deleted
      assert.equal(await Child.countDocuments(), 1);
      assert.equal(await TeacherAssignment.countDocuments({ status: "active" }), 1);

      assert.equal((await reactivate(parent.userId)).status, 200);
      assert.equal(await seen(), 1);
    });

    it("needs the admin's own password", async () => {
      const wrong = await suspend(teacher.id, { password: "wrong" });
      assert.equal(wrong.status, 403);
      assert.equal(wrong.json.error, "wrong_password");
      assert.equal((await suspend(teacher.id, { password: undefined })).status, 400);
      assert.equal((await suspend(teacher.id, { password: { $ne: "" } })).status, 400);
      assert.equal(await statusOf(teacher.id), "active");
      const [event] = await AuditEvent.find({ action: "access.denied" }).lean();
      assert.match(event.meta.reason, /^wrong password: POST/);
    });

    it("stops after 10 wrong passwords, also for the right one", async () => {
      // A mistake in the form is not a wrong password
      for (let i = 0; i < 11; i += 1) {
        assert.equal((await suspend(teacher.id, { reason: "no" })).status, 400);
      }
      for (let i = 0; i < 10; i += 1) {
        assert.equal((await suspend(teacher.id, { password: "wrong" })).status, 403);
      }
      const locked = await suspend(teacher.id);
      assert.equal(locked.status, 429);
      assert.equal(locked.json.error, "confirmation_locked");
      assert.ok(locked.json.retryAfter > 0 && locked.json.retryAfter <= 900);
      const { AdminAttempts } =
        await import("../../../src/features/admin/models/AdminConfirmation.js");
      await AdminAttempts.updateOne({ _id: admin.id }, { $set: { expiresAt: new Date(0) } });
      assert.equal((await suspend(teacher.id, { password: "bad" })).json.remaining, 9);
      // Another admin is not held up
      assert.equal((await suspend(teacher.id, {}, await makeAdmin())).status, 200);
    });

    it("needs a reason from the list, and takes no free text", async () => {
      for (const body of [{ reason: undefined }, { reason: "he shouted" }, { note: "text" }]) {
        assert.equal((await suspend(teacher.id, body)).status, 400);
      }
      assert.equal(await statusOf(teacher.id), "active");
    });

    it("refuses the admin's own account, an unknown one, and one already suspended", async () => {
      assert.equal((await suspend(admin.id)).status, 409);
      assert.equal((await suspend(admin.id.toUpperCase())).status, 409);
      assert.equal((await suspend("a".repeat(24))).status, 404);
      assert.equal((await suspend("not-an-id")).status, 400);
      assert.equal((await suspend(teacher.id)).status, 200);
      assert.equal((await suspend(teacher.id)).status, 409);
      assert.equal(await AuditEvent.countDocuments({ action: "user.suspended" }), 1);
    });

    it("leaves one admin when two suspend each other at the same moment", async () => {
      const second = await makeAdmin();
      const answers = await Promise.all([suspend(second.id), suspend(admin.id, {}, second)]);
      assert.equal(answers.filter((res) => res.status === 200).length, 1);
      assert.equal(await User.countDocuments({ role: "platform_admin", status: "active" }), 1);
    });

    it("changes nothing when the audit event cannot be saved", async (t) => {
      t.mock.method(console, "error", () => {});
      t.mock.method(AuditEvent, "create", () => Promise.reject(new Error("no audit")));
      assert.equal((await suspend(parent.userId)).status, 500);
      assert.equal(await statusOf(parent.userId), "active");
      assert.equal((await Family.findOne({ parentId: parent.userId })).status, "active");
    });
  });

  describe("deactivating", () => {
    const setPassword = (id) => User.updateOne({ _id: id }, { $set: { passwordHash } });

    it("closes an account of any role, and signing in says so", async () => {
      const staff = [];
      for (const role of ["content_admin", "reviewer", "platform_admin"]) {
        staff.push(await makeStaff(role));
      }
      for (const id of [parent.userId, teacher.id, ...staff.map((one) => one.id)]) {
        await setPassword(id);
        const { email, role } = await User.findById(id).lean();
        const res = await deactivate(id);
        assert.equal(res.status, 200, role);
        assert.equal(res.json.user.status, "deactivated");
        assert.equal(res.json.sessionsRevoked, true);

        const signIn = await login(email);
        assert.equal(signIn.status, 403, role);
        assert.equal(signIn.json.error, "account_deactivated");
        assert.equal(signIn.json.message, "Your account has been deactivated");
        assert.equal("token" in signIn.json, false);
      }
      assert.equal((await api("/teacher/children", { token: teacher.token })).status, 401);
      assert.equal((await api("/children", { token: parent.token })).status, 401);
      assert.equal((await Family.findOne({ parentId: parent.userId })).status, "deactivated");

      const events = await AuditEvent.find({ action: "user.deactivated" }).lean();
      assert.equal(events.length, 5);
      assert.deepEqual(events[0].meta, { reason: "left_the_team" });
      assert.equal((await list("?status=deactivated")).json.total, 5);
      assert.equal((await list("?status=active")).json.total, 1);
      // Closed on purpose, so nobody has to look at them
      const dashboard = await api("/admin/dashboard?view=overview", { token: admin.token });
      assert.equal(dashboard.json.needAttention.total, 0);
    });

    it("tells apart suspended and deactivated, only after the right password", async () => {
      await setPassword(teacher.id);
      const { email } = await User.findById(teacher.id).lean();
      const wrong = () =>
        api("/auth/login", { method: "POST", body: { email, password: "Wrong123!" } });

      await suspend(teacher.id);
      assert.equal((await login(email)).json.error, "account_suspended");
      assert.equal((await wrong()).status, 401);
      assert.equal((await deactivate(teacher.id)).status, 200);
      assert.equal((await login(email)).json.error, "account_deactivated");
      const refused = await wrong();
      assert.equal(refused.status, 401);
      assert.equal(refused.json.error, undefined);
    });

    it("opens again with everything it had, and refuses what makes no sense", async () => {
      assert.equal((await deactivate(parent.userId)).status, 200);
      assert.equal((await deactivate(parent.userId)).status, 409);
      assert.equal((await suspend(parent.userId)).status, 409);
      assert.equal((await reactivate(parent.userId)).json.user.status, "active");
      assert.equal((await Family.findOne({ parentId: parent.userId })).status, "active");
      const signedIn = await login(parent.email);
      const mine = await api("/children", { token: signedIn.json.token });
      assert.equal(mine.json.children.length, 1);

      assert.equal((await deactivate(admin.id)).status, 409);
      assert.equal((await deactivate(teacher.id, { reason: "because" })).status, 400);
      assert.equal((await deactivate(teacher.id, { password: "wrong" })).status, 403);
      assert.equal(await statusOf(teacher.id), "active");
    });
  });

  describe("exporting", () => {
    async function download(body, who = admin, password = PASSWORD) {
      const path = "/admin/users/export";
      const values = { content: "details", reason: "family_request", ...body };
      const ctx = await start(path, who.token, values);
      const res = await fetch(apiUrl(path), {
        method: "POST",
        headers: { "content-type": "application/json", authorization: "Bearer " + who.token },
        body: JSON.stringify({ ...values, password, confirmationId: ctx.json.confirmationId }),
      });
      const bytes = Buffer.from(await res.arrayBuffer());
      return { status: res.status, headers: res.headers, text: bytes.toString("utf8") };
    }
    const rowsOf = ({ text }) => {
      const [head, ...lines] = text.replace("\uFEFF", "").trim().split("\r\n");
      const columns = head.split(",");
      return lines.map((line) =>
        Object.fromEntries(line.split(",").map((cell, i) => [columns[i], cell])),
      );
    };

    it("gives the details with the number of children, and never who they are", async () => {
      await User.updateOne({ _id: parent.userId }, { $set: { name: "=مريم" } });
      const file = await download({ ids: [parent.userId, teacher.id, admin.id] });
      assert.equal(file.status, 200);
      assert.match(file.headers.get("content-type"), /^text\/csv/);
      assert.match(
        file.headers.get("content-disposition"),
        /tibyan-account-details-\d{4}-\d\d-\d\d\.csv/,
      );
      assert.equal(file.headers.get("cache-control"), "no-store");
      assert.ok(file.text.startsWith("\uFEFFUser ID,"));

      const [family, staff, platform] = rowsOf(file);
      assert.equal(family["User ID"], parent.userId);
      // A name that looks like a formula stays text
      assert.equal(family.Name, "'=مريم");
      assert.deepEqual(
        [family.Email, family.Role, family.Status, family.Children, family.Plan],
        [parent.email, "Parent", "Active", "1", "Free"],
      );
      assert.match(family["Joined (UTC)"], /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
      assert.deepEqual([staff.Role, staff.Children, staff.Plan], ["Teacher", "1", ""]);
      assert.deepEqual([platform.Role, platform.Children], ["Platform admin", ""]);
      assert.doesNotMatch(file.text, /Sara|\$2b\$|hash|token/i);

      // One event for each account, with the reason
      const events = await AuditEvent.find({ action: "user.data_exported" }).lean();
      assert.deepEqual(
        events.map((event) => String(event.targetId)).sort(),
        [parent.userId, teacher.id, admin.id].sort(),
      );
      assert.equal(events[0].meta.reason, "family_request; details");
      const shown = await api("/admin/audit-events?action=user.data_exported", {
        token: admin.token,
      });
      assert.equal(shown.json.items[0].meta.reason, "family_request");
    });

    it("gives what they did and what was done to them, without the child's own login", async () => {
      await suspend(teacher.id);
      await AuditEvent.create([
        {
          actorId: parent.userId,
          actorRole: "child",
          action: "child.signed_in",
          result: "success",
        },
        {
          actorId: parent.userId,
          actorRole: "parent",
          action: "account.password_changed",
          targetType: "User",
          targetId: parent.userId,
          result: "success",
        },
      ]);
      const rows = rowsOf(
        await download({ ids: [parent.userId, teacher.id], content: "activity" }),
      );
      assert.deepEqual(
        rows.map((row) => [row["User ID"], row.Activity, row["Done by"], row.Reason]),
        [
          [parent.userId, "Account password changed", "Account owner", ""],
          [teacher.id, "User suspended", "Platform admin", "Security"],
        ],
      );
    });

    it("is for a platform admin with their password, and all of the accounts or none", async () => {
      const ids = [teacher.id];
      assert.equal((await download({ ids }, teacher)).status, 403);
      assert.equal((await download({ ids }, admin, "wrong")).status, 403);
      assert.equal((await download({ ids: [...ids, "a".repeat(24)] })).status, 404);
      for (const body of [
        { ids: [] },
        { ids: ["nope"] },
        { ids: [{ $ne: "" }] },
        { ids: Array(101).fill(teacher.id) },
        { ids, content: "passwords" },
        { ids, reason: "curious" },
        { ids, extra: 1 },
      ]) {
        assert.equal((await download(body)).status, 400, JSON.stringify(body).slice(0, 80));
      }
      assert.equal(await AuditEvent.countDocuments({ action: "user.data_exported" }), 0);
    });

    it("sends nothing when it cannot be written down", async (t) => {
      t.mock.method(console, "error", () => {});
      t.mock.method(AuditEvent, "create", () => Promise.reject(new Error("no audit")));
      const file = await download({ ids: [parent.userId] });
      assert.equal(file.status, 500);
      assert.ok(!file.text.includes(parent.email));
    });
  });

  describe("reactivating", () => {
    it("lets them sign in again, but not with a login from before", async () => {
      await suspend(parent.userId);
      const res = await reactivate(parent.userId);
      assert.equal(res.status, 200);
      assert.equal(res.json.user.status, "active");

      assert.equal((await api("/children", { token: parent.token })).status, 401);
      const signedIn = await login(parent.email);
      assert.equal(signedIn.status, 200);
      const mine = await api("/children", { token: signedIn.json.token });
      assert.equal(mine.json.children.length, 1);

      const events = await AuditEvent.find({ action: "user.reactivated" }).lean();
      assert.equal(events.length, 1);
      assert.equal(String(events[0].targetId), parent.userId);
    });

    it("needs the password too, and an account that is suspended", async () => {
      assert.equal((await reactivate(teacher.id)).status, 409);
      await suspend(teacher.id);
      assert.equal((await reactivate(teacher.id, { password: "wrong" })).status, 403);
      assert.equal(await statusOf(teacher.id), "suspended");
      assert.equal((await reactivate(teacher.id)).status, 200);
    });
  });

  const create = (token, body) => confirmed("/admin/users", { method: "POST", token, body });

  describe("deleting", () => {
    const remove = async (id, email, extra = {}) =>
      confirmed(`/admin/users/${id}/delete`, {
        method: "POST",
        token: admin.token,
        body: { reason: "asked_by_owner", email, password: PASSWORD, ...extra },
      });
    const emailOf = async (id) => (await User.findById(id).select("email").lean()).email;

    it("deletes a parent with the family and the children, and frees the email", async () => {
      const email = await emailOf(parent.userId);
      const done = await remove(parent.userId, email.toUpperCase());
      assert.equal(done.status, 200);
      assert.equal(await User.countDocuments({ _id: parent.userId }), 0);
      assert.equal(await Family.countDocuments({ parentId: parent.userId }), 0);
      assert.equal(await Child.countDocuments({ _id: child.id }), 0);
      assert.equal(await TeacherAssignment.countDocuments({ childId: child.id }), 0);
      assert.equal((await api("/children", { token: parent.token })).status, 401);

      const event = await AuditEvent.findById(done.json.auditId).lean();
      assert.equal(event.action, "user.deleted");
      assert.equal(String(event.actorId), admin.id);
      assert.equal(String(event.targetId), parent.userId);
      assert.equal(event.meta.reason, "asked_by_owner");
      assert.ok(!JSON.stringify(event).includes(email));

      const again = await create(admin.token, {
        name: "Someone New",
        email,
        role: "reviewer",
        password: PASSWORD,
      });
      assert.equal(again.status, 201);
    });

    it("deletes a staff member with their profile, but not a teacher who has children", async () => {
      const busy = await remove(teacher.id, await emailOf(teacher.id));
      assert.equal(busy.status, 409);
      assert.equal(await User.countDocuments({ _id: teacher.id }), 1);

      await TeacherAssignment.updateMany({}, { $set: { status: "ended" } });
      await TeacherProfile.create({ teacherId: teacher.id, city: "Amman" });
      const done = await remove(teacher.id, await emailOf(teacher.id));
      assert.equal(done.status, 200);
      assert.equal(await User.countDocuments({ _id: teacher.id }), 0);
      assert.equal(await TeacherProfile.countDocuments({ teacherId: teacher.id }), 0);
      assert.equal((await api("/teacher/children", { token: teacher.token })).status, 401);
      // The child stays with the family
      assert.equal(await Child.countDocuments({ _id: child.id }), 1);
    });

    it("needs the right email, a reason and the password, and never the admin's own account", async () => {
      const email = await emailOf(parent.userId);
      const wrong = await remove(parent.userId, "other@test.com");
      assert.deepEqual([wrong.status, wrong.json.error], [409, "email_mismatch"]);
      assert.equal((await remove(parent.userId, email, { reason: "because" })).status, 400);
      assert.equal((await remove(parent.userId, email, { password: "Wrong-1234!" })).status, 403);
      assert.equal((await remove(admin.id, await emailOf(admin.id))).status, 409);
      assert.equal((await remove("f".repeat(24), email)).status, 404);
      assert.equal(await User.countDocuments({ _id: parent.userId }), 1);
      assert.equal(await Child.countDocuments({ _id: child.id }), 1);
    });

    it("keeps everything when the audit event cannot be saved", async (t) => {
      const email = await emailOf(parent.userId);
      t.mock.method(AuditEvent, "create", async () => {
        throw new Error("no log");
      });
      assert.equal((await remove(parent.userId, email)).status, 500);
      assert.equal(await User.countDocuments({ _id: parent.userId }), 1);
      assert.equal(await Child.countDocuments({ _id: child.id }), 1);
    });
  });

  describe("an email is one account on the whole platform", () => {
    const check = (email, token = admin.token) =>
      api("/admin/users/check-email", { method: "POST", token, body: { email } });

    it("says before the password whether a new account can have it", async () => {
      await User.updateOne({ _id: parent.userId }, { $set: { status: "deactivated" } });
      const { email } = await User.findById(parent.userId).lean();
      const used = await check(` ${email.toUpperCase()} `);
      assert.equal(used.status, 200);
      assert.equal(used.json.available, false);
      assert.deepEqual(used.json.account, {
        id: parent.userId,
        role: "parent",
        status: "deactivated",
      });
      const free = await check("nobody.has.this@test.com");
      assert.deepEqual([free.json.available, free.json.account], [true, null]);
      assert.equal((await check("not an email")).status, 400);
      assert.equal((await check(email, teacher.token)).status, 403);
    });

    it("refuses a staff account with an email that a parent or another staff member has", async () => {
      for (const id of [parent.userId, teacher.id]) {
        const { email } = await User.findById(id).lean();
        const made = await create(admin.token, {
          name: "Someone New",
          email: email.toUpperCase(),
          role: "teacher",
          password: PASSWORD,
        });
        assert.deepEqual([made.status, made.json.error], [409, "email_in_use"]);
        assert.equal(await User.countDocuments({ email }), 1);
      }
    });

    it("makes one account when two admins use the same email at the same moment", async () => {
      await User.init();
      const other = await makeAdmin();
      const body = { name: "Twice", email: "twice@test.com", role: "teacher", password: PASSWORD };
      const made = await Promise.all([admin, other].map(({ token }) => create(token, body)));
      assert.deepEqual(made.map((res) => res.status).sort(), [201, 409]);
      assert.equal(await User.countDocuments({ email: "twice@test.com" }), 1);
    });
  });
});
