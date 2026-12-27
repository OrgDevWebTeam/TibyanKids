// A platform admin makes accounts for teachers and staff, and changes their role (FR-ADM-001)
import { confirmed } from "../../helpers/adminConfirmation.js";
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
} from "../../helpers/api.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Booking from "../../../src/features/teaching/models/Booking.js";
import GroupSession from "../../../src/features/teaching/models/GroupSession.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherProfile from "../../../src/features/teaching/models/TeacherProfile.js";
import User from "../../../src/features/accounts/models/User.js";

const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");

const PASSWORD = "Password123!";
const FIRST = "MyFirst456?";

describe("admin staff accounts (FR-ADM-001)", () => {
  let admin;
  let passwordHash;
  let count = 0;

  before(async () => {
    await startTestApp();
    passwordHash = await bcrypt.hash(PASSWORD, 4);
  });
  after(stopTestApp);

  beforeEach(async () => {
    admin = await makeAdmin();
    await AuditEvent.collection.deleteMany({});
  });

  async function makeAdmin() {
    const made = await makeStaff("platform_admin");
    await User.updateOne({ _id: made.id }, { $set: { passwordHash } });
    return made;
  }
  const newEmail = () => {
    count += 1;
    return `new${count}@test.com`;
  };
  const post = (path, body) => api(`/auth/${path}`, { method: "POST", body });
  const login = (email, password) => post("login", { email, password });
  const mailsTo = (email) => outbox.filter((mail) => mail.to === email);
  const codeOf = (email) => mailsTo(email).at(-1)?.code;
  const reset = (email, code, newPassword = FIRST) =>
    post("reset-password", { email, code, newPassword });
  const create = (body = {}, who = admin) =>
    confirmed("/admin/users", {
      method: "POST",
      token: who.token,
      body: { name: "Omar", email: newEmail(), role: "teacher", password: PASSWORD, ...body },
    });
  const changeRole = (id, body = {}, who = admin) =>
    confirmed(`/admin/users/${id}/role`, {
      method: "PATCH",
      token: who.token,
      body: { role: "content_admin", password: PASSWORD, ...body },
    });
  const roleOf = async (id) => (await User.findById(id).lean()).role;
  const emailOf = async (id) => (await User.findById(id).lean()).email;
  const forgot = async (email) => {
    const res = await post("forgot-password", { email });
    // The email goes out after the answer, so wait for it
    for (let i = 0; i < 5; i += 1) await new Promise((resolve) => setTimeout(resolve, 20));
    return res;
  };

  const read = (path, who = admin) => api("/admin/users" + path, { token: who.token });
  it("scopes counts, results and profile fields to staff", async () => {
    const parent = await registerParent();
    const teacher = await makeStaff("teacher");
    const qualification = {
      name: "Diploma",
      institution: "College",
      year: 2020,
    };
    await TeacherProfile.create({
      teacherId: teacher.id,
      nationality: "JO",
      subjects: ["arabic"],
      qualifications: [qualification],
    });
    const page = await read("?scope=staff&limit=1&page=2");
    assert.equal(page.status, 200);
    assert.equal(page.json.users.length, 1);
    assert.equal(page.json.total, page.json.accounts);
    assert.equal(
      page.json.total,
      Object.values(page.json.roleCounts).reduce((a, b) => a + b, 0),
    );
    assert.equal(page.json.roleCounts.teacher, await User.countDocuments({ role: "teacher" }));
    assert.equal((await read("?scope=staff&role=parent")).status, 400);
    assert.equal((await read("?scope=staff&search=" + parent.userId)).json.total, 0);
    assert.equal((await read("?scope=staff&role=teacher&search=" + teacher.id)).json.total, 1);
    assert.equal((await read("/" + parent.userId + "?scope=staff")).status, 404);
    assert.equal((await read("?scope=staff", teacher)).status, 403);
    const detail = (await read("/" + teacher.id + "?scope=staff")).json.user;
    assert.deepEqual(detail.profile.qualifications, [qualification]);
    assert.equal((await read("/" + teacher.id + "?scope=staff", parent)).status, 403);
    assert.equal((await read("?scope=customers&search=" + teacher.id)).json.total, 0);
    assert.equal((await read("/" + teacher.id + "?scope=customers")).status, 404);
    assert.equal(detail.profile.nationality, "JO");
    assert.equal(detail.profile.heldThisWeek, null);
    assert.equal(detail.passwordHash, undefined);
    assert.equal((await read("/" + admin.id + "?scope=staff")).json.user.profile, null);
  });
  it("audits denied grants and rejects stale role changes", async () => {
    const teacher = await makeStaff("teacher");
    const email = newEmail();
    const role = "platform_admin";
    for (const r of [await create({ email, role }), await changeRole(teacher.id, { role })]) {
      assert.equal(r.status, 403);
      assert.equal((await AuditEvent.findById(r.json.auditId)).result, "denied");
    }
    assert.equal(await User.exists({ email }), null);
    assert.equal((await changeRole(teacher.id, { fromRole: "reviewer" })).status, 409);
    assert.equal(await roleOf(teacher.id), "teacher");
    const detail = (await read("/" + teacher.id + "?scope=staff")).json.user;
    assert.deepEqual(Object.keys(detail.activity[0]).sort(), ["action", "createdAt", "result"]);
  });
  describe("a new account", () => {
    it("waits for its first password, set with an emailed code, for every role", async () => {
      for (const role of ["teacher", "content_admin", "reviewer"]) {
        const email = newEmail();
        const made = await create({ email: ` ${email.toUpperCase()} `, role });
        assert.equal(made.status, 201);
        assert.equal(made.json.codeSent, true);
        assert.deepEqual(
          [made.json.user.email, made.json.user.role, made.json.user.status],
          [email, role, "pending"],
        );
        assert.doesNotMatch(JSON.stringify(made.json), /hash|invited|\b\d{6}\b/i);
        // The admin's password is not the person's
        assert.equal((await login(email, PASSWORD)).status, 401);

        const [mail, ...others] = mailsTo(email);
        assert.equal(others.length, 0);
        assert.match(mail.email.subject, /Welcome to the Tibyan Kids team/);
        assert.ok(mail.email.text.includes(`/en/set-password#email=${encodeURIComponent(email)}`));
        assert.equal((await reset(email, mail.code)).status, 200);
        const signedIn = await login(email, FIRST);
        assert.equal(signedIn.status, 200);
        assert.equal(signedIn.json.user.role, role);
        const shown = await api(`/admin/users/${made.json.user.id}`, { token: admin.token });
        assert.equal(shown.json.user.status, "active");
      }
    });

    it("is written to the audit log, with the role and without the person's details", async () => {
      const { json } = await create({ name: "Maryam", role: "reviewer" });
      const events = await AuditEvent.find({ action: "user.created" }).lean();
      assert.equal(events.length, 1);
      assert.equal(String(events[0].actorId), admin.id);
      assert.equal(String(events[0].targetId), json.user.id);
      assert.deepEqual(events[0].meta, { toRole: "reviewer" });
      assert.doesNotMatch(JSON.stringify(events), /Maryam|@test|Password123/);
    });

    it("can ask for a new code while it waits, and not after", async () => {
      const email = newEmail();
      await create({ email, role: "content_admin" });
      const first = codeOf(email);
      await forgot(email);
      assert.equal(mailsTo(email).length, 2);
      if (codeOf(email) !== first) assert.equal((await reset(email, first)).status, 400);
      assert.equal((await reset(email, codeOf(email))).status, 200);

      // From now on a staff mailbox alone does not open the account (SEC-012)
      await forgot(email);
      assert.equal(mailsTo(email).length, 2);
      assert.equal((await login(email, FIRST)).status, 200);
    });

    it("has a day to use the code, and 5 tries", async () => {
      const email = newEmail();
      await create({ email });
      const { passwordResetExpiresAt: until } = await User.findOne({ email })
        .select("passwordResetExpiresAt")
        .lean();
      const hours = (until - Date.now()) / 3600000;
      assert.ok(hours > 23.9 && hours <= 24, String(hours));
      const wrong = codeOf(email) === "111111" ? "222222" : "111111";
      for (let i = 0; i < 5; i += 1) assert.equal((await reset(email, wrong)).status, 400);
      assert.equal((await reset(email, codeOf(email))).status, 400);
    });

    it("gets a new code from the admin only while it waits", async (t) => {
      const invite = (id, who = admin) =>
        api(`/admin/users/${id}/invite`, { method: "POST", token: who.token });
      const email = newEmail();
      const { id } = (await create({ email, role: "reviewer" })).json.user;
      const first = codeOf(email);
      assert.equal((await invite(id, await makeStaff("content_admin"))).status, 403);
      const sent = await invite(id);
      assert.equal(sent.status, 200);
      assert.doesNotMatch(JSON.stringify(sent.json), /\d{6}/);
      assert.equal(mailsTo(email).length, 2);
      if (codeOf(email) !== first) assert.equal((await reset(email, first)).status, 400);
      const events = await AuditEvent.find({ action: "user.invite_resent" }).lean();
      assert.deepEqual(
        events.map((e) => [String(e.actorId), String(e.targetId)]),
        [[admin.id, id]],
      );

      // A failed email is an error, and is not written down as sent
      t.mock.method(console, "error", () => {});
      const failing = t.mock.method(mailer, "sendStaffInviteEmail", () =>
        Promise.reject(new Error("mail is down")),
      );
      assert.equal((await invite(id)).status, 500);
      failing.mock.restore();
      assert.equal(await AuditEvent.countDocuments({ action: "user.invite_resent" }), 1);

      for (const status of [200, 200, 429]) assert.equal((await invite(id)).status, status);
      assert.equal((await reset(email, codeOf(email))).status, 200);
      assert.equal((await invite(id)).status, 409);
      const parent = await registerParent();
      assert.equal((await invite(parent.userId)).status, 404);
    });

    it("cannot be opened when it was suspended before its first password", async () => {
      const email = newEmail();
      const { json } = await create({ email });
      const suspended = await confirmed(`/admin/users/${json.user.id}/suspend`, {
        method: "POST",
        token: admin.token,
        body: { reason: "other", password: PASSWORD },
      });
      assert.equal(suspended.status, 200);
      assert.equal((await reset(email, codeOf(email))).status, 400);
    });

    it("is kept when the email fails, and says so", async (t) => {
      t.mock.method(console, "error", () => {});
      const failing = t.mock.method(mailer, "sendStaffInviteEmail", () =>
        Promise.reject(new Error("mail is down")),
      );
      const email = newEmail();
      const made = await create({ email });
      assert.deepEqual([made.status, made.json.codeSent], [201, false]);
      failing.mock.restore();
      await forgot(email);
      assert.equal((await reset(email, codeOf(email))).status, 200);
    });

    it("needs its own email, also when two are made at the same moment", async () => {
      const parent = await registerParent();
      assert.equal((await create({ email: parent.email })).status, 409);
      const email = newEmail();
      const answers = await Promise.all([create({ email }), create({ email })]);
      assert.deepEqual(answers.map((res) => res.status).sort(), [201, 409]);
      assert.equal(await User.countDocuments({ email }), 1);
      assert.equal(await AuditEvent.countDocuments({ action: "user.created" }), 1);
    });

    it("refuses other roles, other fields and bad values", async () => {
      const before = await User.countDocuments();
      for (const body of [
        { role: "parent" },
        { role: "child" },
        { role: "unknown_role" },
        { role: undefined },
        { name: " " },
        { email: "not-an-email" },
        { email: { $ne: "" } },
        { status: "active" },
        { emailVerifiedAt: "2026-01-01" },
        { password: undefined },
      ]) {
        assert.equal((await create(body)).status, 400, JSON.stringify(body));
      }
      const wrong = await create({ password: "wrong" });
      assert.deepEqual([wrong.status, wrong.json.error], [403, "wrong_password"]);
      assert.equal(await User.countDocuments(), before);
    });
  });

  describe("changing a role", () => {
    it("signs the person out, opens the new role and writes both roles down", async () => {
      const reviewer = await makeStaff("reviewer");
      const res = await changeRole(reviewer.id, { role: "teacher" });
      assert.equal(res.status, 200);
      assert.equal(res.json.user.role, "teacher");
      assert.equal(await roleOf(reviewer.id), "teacher");
      assert.equal((await api("/teacher/children", { token: reviewer.token })).status, 401);

      const events = await AuditEvent.find({ action: "role.changed" }).lean();
      assert.equal(events.length, 1);
      assert.equal(String(events[0].targetId), reviewer.id);
      assert.deepEqual(events[0].meta, { fromRole: "reviewer", toRole: "teacher" });
    });

    it("waits until a teacher has no children and no coming group session", async () => {
      const teacher = await makeStaff("teacher");
      const parent = await registerParent();
      const child = await createChild(parent.token);
      const assignment = await TeacherAssignment.create({
        teacherId: teacher.id,
        childId: child.id,
        familyId: parent.familyId,
        assignedBy: admin.id,
      });
      const impact = (await read("/" + teacher.id + "?scope=staff")).json.user;
      assert.equal(impact.children, 1);
      assert.ok(!JSON.stringify(impact).includes(String(assignment.childId)));
      const refused = await changeRole(teacher.id);
      assert.equal(refused.status, 409);
      assert.match(refused.json.message, /children \(1\)/);
      await TeacherAssignment.updateOne({ _id: assignment._id }, { $set: { status: "ended" } });

      // Booked with the teacher and not assigned yet: the family would lose the lesson too
      await api("/consents", {
        method: "POST",
        token: parent.token,
        body: { childId: child.id, status: "granted", policyVersion: "v1" },
      });
      const booking = await Booking.create({
        teacherId: teacher.id,
        childId: child.id,
        familyId: parent.familyId,
        bookedBy: parent.userId,
        topic: "First lesson",
        weekday: 1,
        start: 600,
        minutes: 45,
        timeZone: "UTC",
        approval: "pending",
      });
      assert.equal((await read("/" + teacher.id + "?scope=staff")).json.user.children, 1);
      assert.match((await changeRole(teacher.id)).json.message, /children \(1\)/);
      await Booking.updateOne({ _id: booking._id }, { $set: { status: "cancelled" } });

      const session = (startsAt) =>
        GroupSession.create({
          teacherId: teacher.id,
          title: "Tajweed",
          subject: "quran",
          startsAt,
          endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
          minutes: 30,
          seats: 4,
        });
      await session(new Date(Date.now() - 86400000));
      const coming = await session(new Date(Date.now() + 86400000));
      assert.equal((await read("/" + teacher.id + "?scope=staff")).json.user.upcomingGroups, 1);
      assert.match((await changeRole(teacher.id)).json.message, /group sessions \(1\)/);
      assert.equal(await roleOf(teacher.id), "teacher");
      await GroupSession.updateOne({ _id: coming._id }, { $set: { status: "cancelled" } });

      // A session in the past does not matter
      assert.equal((await changeRole(teacher.id)).status, 200);
    });

    it("stops a teacher's code for a new password when they become an admin", async () => {
      const teacher = await makeStaff("teacher");
      const email = await emailOf(teacher.id);
      await forgot(email);
      assert.equal((await changeRole(teacher.id, { role: "content_admin" })).status, 200);
      assert.equal((await reset(email, codeOf(email))).status, 400);
    });

    it("refuses a parent, the same role, the own account and an unknown one", async () => {
      const parent = await registerParent();
      assert.equal((await changeRole(parent.userId)).status, 409);
      assert.equal(await roleOf(parent.userId), "parent");
      const reviewer = await makeStaff("reviewer");
      assert.equal((await changeRole(reviewer.id, { role: "reviewer" })).status, 409);
      assert.equal((await changeRole(admin.id)).status, 409);
      assert.equal((await changeRole(admin.id.toUpperCase())).status, 409);
      assert.equal((await changeRole("a".repeat(24))).status, 404);
      assert.equal((await changeRole("not-an-id")).status, 400);
      for (const role of ["parent", "child", "unknown_role", { $ne: "x" }]) {
        assert.equal((await changeRole(reviewer.id, { role })).status, 400);
      }
      assert.equal(await AuditEvent.countDocuments({ action: "role.changed" }), 0);
    });

    it("needs the admin's own password", async () => {
      const reviewer = await makeStaff("reviewer");
      assert.equal((await changeRole(reviewer.id, { password: "wrong" })).status, 403);
      assert.equal((await changeRole(reviewer.id, { password: undefined })).status, 400);
      assert.equal(await roleOf(reviewer.id), "reviewer");
    });

    it("leaves one admin when two change each other at the same moment", async () => {
      await User.collection.deleteMany({ role: "platform_admin" });
      const [first, second] = [await makeAdmin(), await makeAdmin()];
      const answers = await Promise.all([
        changeRole(second.id, {}, first),
        changeRole(first.id, {}, second),
      ]);
      assert.equal(answers.filter((res) => res.status === 200).length, 1);
      assert.equal(await User.countDocuments({ role: "platform_admin" }), 1);
    });

    it("changes nothing when the audit event cannot be saved", async (t) => {
      const reviewer = await makeStaff("reviewer");
      t.mock.method(console, "error", () => {});
      t.mock.method(AuditEvent, "create", () => Promise.reject(new Error("no audit")));
      assert.equal((await changeRole(reviewer.id)).status, 500);
      assert.equal(await roleOf(reviewer.id), "reviewer");
      const email = newEmail();
      assert.equal((await create({ email })).status, 500);
      assert.equal(await User.countDocuments({ email }), 0);
      assert.equal(mailsTo(email).length, 0);
    });
  });

  it("is for platform admins only", async () => {
    const reviewer = await makeStaff("reviewer");
    const others = [await registerParent(), await makeStaff("teacher"), reviewer];
    for (const who of [...others, await makeStaff("content_admin")]) {
      assert.equal((await create({}, who)).status, 403);
      assert.equal((await changeRole(reviewer.id, {}, who)).status, 403);
    }
    assert.equal((await create({}, {})).status, 401);
  });
});
