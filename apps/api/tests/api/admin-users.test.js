// The platform admin's Users page (FR-ADM-001): find accounts, suspend them and open them again
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcrypt";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../helpers/api.js";
import AuditEvent from "../../src/Models/AuditEvent.js";
import Child from "../../src/Models/Child.js";
import Family from "../../src/Models/Family.js";
import TeacherAssignment from "../../src/Models/TeacherAssignment.js";
import User from "../../src/Models/User.js";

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
  const list = (query = "", who = admin) => api(`/admin/users${query}`, { token: who.token });
  const one = (id, who = admin) => api(`/admin/users/${id}`, { token: who.token });
  const suspend = (id, body = {}, who = admin) =>
    api(`/admin/users/${id}/suspend`, {
      method: "POST",
      token: who.token,
      body: { reason: "security", password: PASSWORD, ...body },
    });
  const reactivate = (id, body = {}, who = admin) =>
    api(`/admin/users/${id}/reactivate`, {
      method: "POST",
      token: who.token,
      body: { password: PASSWORD, ...body },
    });
  const login = (email) =>
    api("/auth/login", { method: "POST", body: { email, password: PASSWORD } });
  const statusOf = async (id) => (await User.findById(id).lean()).status;

  it("scopes Customers and preserves real admin roles, dashboard totals and privacy", async () => {
    const path = "?scope=customers";
    await makeStaff("content_admin");
    await makeStaff("reviewer");
    await makeStaff("analytics_support");
    const excluded = await makeStaff("child");
    await User.updateOne({ _id: excluded.id }, { $set: { status: "suspended" } });
    await registerParent({ verified: false });
    await suspend(teacher.id);
    const { json } = await list(path + "&limit=2&page=2");
    assert.deepEqual(
      [json.accounts, json.total, json.needAttention, json.pages, json.users.length],
      [6, 6, 2, 3, 2],
    );
    const dashboard = await api("/admin/dashboard?view=overview", { token: admin.token });
    assert.equal(dashboard.json.needAttention.total, json.needAttention);
    const admins = (await list(path + "&role=admin")).json;
    assert.deepEqual(admins.users.map((u) => u.role).sort(), [
      "content_admin",
      "platform_admin",
      "reviewer",
    ]);
    assert.doesNotMatch(JSON.stringify(admins), /password|tokenVersion|familyId|childId/);
    assert.equal((await list(path + "&role=teacher&status=suspended")).json.total, 1);
    assert.equal((await list(path + "&role=parent&search=" + parent.userId)).json.total, 1);
    assert.equal((await list(path + "&role=child")).status, 400);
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
      const { joinedAt, ...user } = json.users[0];
      assert.ok(joinedAt);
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
      assert.equal((await login(parent.email)).status, 401);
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
      assert.equal((await suspend(teacher.id)).status, 429);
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
      assert.equal((await suspend("not-an-id")).status, 404);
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
});
