// Group sessions (FE-08): a teacher plans one, and parents give their child a seat in it
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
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
import GroupEnrollment from "../../../src/features/teaching/models/GroupEnrollment.js";
import GroupSession from "../../../src/features/teaching/models/GroupSession.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import User from "../../../src/features/accounts/models/User.js";
import { sendLessonReminders } from "../../../src/features/teaching/services/lessonReminders.js";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const LINK = "https://meet.google.com/abc-defg-hij";

// Every session needs a link of its own
let links = 0;
const newLink = () => {
  links += 1;
  const letters = String(links)
    .padStart(3, "0")
    .replace(/\d/g, (digit) => "abcdefghij"[digit]);
  return `https://meet.google.com/new-link-${letters}`;
};

describe("group sessions (FE-08)", () => {
  let admin;
  let teacher;
  let families;

  before(async () => {
    await startTestApp();
    await Promise.all([GroupEnrollment.init(), Notification.init(), TeacherAssignment.init()]);
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [GroupSession, GroupEnrollment, Booking, Notification, TeacherAssignment]) {
      await Model.deleteMany({});
    }
    teacher = await makeStaff("teacher");
    families = [];
    for (let i = 0; i < 3; i += 1) families.push(await makeFamily());
  });

  /** A parent with one active child of 9, assigned to the teacher. */
  async function makeFamily({ assign = true } = {}) {
    const parent = await registerParent();
    const child = await createChild(parent.token);
    await consent(parent, child, "granted");
    if (assign) await assignTo(teacher, child);
    return { parent, child };
  }
  const consent = (parent, child, status) =>
    api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status, policyVersion: "v1" },
    });
  const assignTo = (who, child) =>
    api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: child.id },
    });

  const plan = (extra = {}) => ({
    title: "Tajweed together",
    subject: "quran",
    startsAt: new Date(Date.now() + 2 * DAY).toISOString(),
    minutes: 45,
    seats: 2,
    meetingUrl: newLink(),
    ...extra,
  });
  const create = (extra, who = teacher) =>
    api("/teacher/group-sessions", { method: "POST", token: who.token, body: plan(extra) });
  const made = async (extra) => {
    const res = await create(extra);
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.session;
  };
  const mine = async (who = teacher) =>
    (await api("/teacher/group-sessions", { token: who.token })).json.sessions;
  const seen = async ({ parent, child }) =>
    (await api(`/children/${child.id}/group-sessions`, { token: parent.token })).json.sessions;
  const act = (action, session, { parent, child }, method = "POST") =>
    api(`/children/${child.id}/group-sessions/${session.id}/${action}`, {
      method,
      token: parent.token,
    });
  const enroll = (session, family) => act("enroll", session, family);
  const leave = (session, family) => act("leave", session, family, "PATCH");
  const teach = (path, method, body, who = teacher) =>
    api(`/teacher/group-sessions/${path}`, { method, token: who.token, body });
  const inDays = (days) => new Date(Date.now() + days * DAY).toISOString();
  // Moves a session in time, which no route can do
  const moveTo = (session, startsAt) =>
    GroupSession.collection.updateOne(
      { teacherId: { $exists: true }, title: session.title },
      { $set: { startsAt, endsAt: new Date(startsAt.getTime() + session.minutes * MINUTE) } },
    );

  it("a teacher plans a session, and a parent takes a seat for their child", async () => {
    const session = await made();
    assert.deepEqual([session.seats, session.seatsLeft, session.children], [2, 2, []]);

    const [open] = await seen(families[0]);
    assert.equal(open.id, session.id);
    assert.deepEqual([open.enrolled, open.seatsLeft], [false, 2]);
    assert.equal(open.teacher.id, teacher.id);

    const res = await enroll(session, families[0]);
    assert.equal(res.status, 201);
    assert.deepEqual([res.json.session.enrolled, res.json.session.seatsLeft], [true, 1]);
    assert.equal((await enroll(session, families[0])).status, 409);

    const [planned] = await mine();
    assert.deepEqual(
      planned.children.map((child) => child.id),
      [families[0].child.id],
    );
  });

  it("shows another family the seats left, never whose they are", async () => {
    const session = await made();
    await enroll(session, families[0]);
    const [open] = await seen(families[1]);
    assert.deepEqual([open.seatsLeft, open.enrolled], [1, false]);
    assert.ok(!JSON.stringify(open).includes(families[0].child.id));
    assert.equal("children" in open, false);
  });

  it("gives the last seat once, also when two parents ask at the same moment", async () => {
    const session = await made();
    await enroll(session, families[0]);
    const results = await Promise.all([enroll(session, families[1]), enroll(session, families[2])]);
    assert.deepEqual(results.map((res) => res.status).sort(), [201, 409]);
    assert.equal(
      await GroupEnrollment.countDocuments({ sessionId: session.id, status: "active" }),
      2,
    );
    // A seat given back can be taken
    assert.equal((await leave(session, families[0])).status, 200);
    assert.equal((await leave(session, families[0])).status, 404);
    const waiting = results[0].status === 409 ? families[1] : families[2];
    assert.equal((await enroll(session, waiting)).status, 201);
  });

  it("a seat can be given back until 15 minutes before, and the teacher is told", async () => {
    const session = await made();
    await enroll(session, families[0]);
    await moveTo(session, new Date(Date.now() + 14 * MINUTE));
    const late = await leave(session, families[0]);
    assert.deepEqual([late.status, late.json.error], [409, "too_late"]);
    assert.ok(late.json.cancelBefore);
    assert.equal(await Notification.countDocuments({ userId: teacher.id }), 0);

    await moveTo(session, new Date(Date.now() + 16 * MINUTE));
    assert.equal((await leave(session, families[0])).status, 200);
    const [notice] = await Notification.find({ userId: teacher.id }).lean();
    assert.equal(notice.type, "lesson_cancelled");
    assert.match(notice.title.en, /left the group session/);
  });

  it("is for every family, and the seat shows the teacher that child in this session only", async () => {
    const other = await makeFamily({ assign: false });
    const session = await made();
    assert.equal((await seen(other))[0].id, session.id);
    assert.equal((await enroll(session, other)).status, 201);
    assert.equal((await seen(other))[0].enrolled, true);

    const [planned] = await mine();
    assert.deepEqual(
      planned.children.map((child) => child.id),
      [other.child.id],
    );
    // Not a student of the teacher: no list, no progress
    const students = await api("/teacher/children", { token: teacher.token });
    assert.ok(!JSON.stringify(students.json).includes(other.child.id));
    const child = await api(`/teacher/children/${other.child.id}`, { token: teacher.token });
    assert.equal(child.status, 404);

    // The room opens for the seat, the reminder reaches the parent, and a note can follow
    await moveTo(session, new Date(Date.now() + 10 * MINUTE));
    assert.equal((await act("room", session, other)).status, 200);
    await sendLessonReminders();
    assert.equal(
      await Notification.countDocuments({ childId: other.child.id, type: "lesson_starting" }),
      1,
    );
    await moveTo(session, new Date(Date.now() - 2 * 60 * MINUTE));
    const path = (id) => `${session.id}/children/${id}/note`;
    assert.equal((await teach(path(other.child.id), "PUT", { text: "Well done" })).status, 200);
    // A child with no seat in it stays closed
    const third = await makeFamily({ assign: false });
    assert.equal((await teach(path(third.child.id), "PUT", { text: "Hello" })).status, 404);
    assert.equal(await TeacherAssignment.countDocuments({ childId: other.child.id }), 0);
  });

  it("tells the teacher when a child who is not their student leaves", async () => {
    const other = await makeFamily({ assign: false });
    const session = await made();
    await enroll(session, other);
    assert.equal((await leave(session, other)).status, 200);
    assert.equal(await Notification.countDocuments({ userId: teacher.id }), 1);
    assert.deepEqual((await mine())[0].children, []);
  });

  it("a parent with no child sees the sessions and the teachers, and can book nothing", async () => {
    const session = await made();
    await made({ title: "Older", ageBand: "12-14", startsAt: inDays(3) });
    const gone = await makeStaff("teacher");
    await create({ title: "Gone" }, gone);
    await User.updateOne({ _id: gone.id }, { status: "suspended" });
    const hours = {
      timeZone: "Asia/Amman",
      windows: [{ weekday: 1, start: "16:00", end: "18:00" }],
    };
    const saved = await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: hours,
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.json));

    const parent = await registerParent();
    const read = (path) => api(`/families/me/${path}`, { token: parent.token });
    const groups = await read("group-sessions");
    assert.equal(groups.status, 200);
    assert.deepEqual(
      groups.json.sessions.map(({ title }) => title),
      ["Tajweed together", "Older"],
    );
    // Never the link, nor who is coming
    assert.equal("meetingUrl" in groups.json.sessions[0], false);
    assert.equal("children" in groups.json.sessions[0], false);

    const teachers = await read("teachers");
    assert.ok(teachers.json.familyTimeZone);
    const mineIs = teachers.json.teachers.find(({ id }) => id === teacher.id);
    assert.ok(mineIs.freeSlots.length > 0);
    assert.equal((await read(`teachers/${teacher.id}/profile`)).json.teacher.id, teacher.id);
    assert.equal((await read(`teachers/${gone.id}/profile`)).status, 404);

    // No route takes a seat without a child, and another family's child is not theirs
    const mixed = { parent, child: families[0].child };
    assert.equal((await enroll(session, mixed)).status, 404);
    for (const token of [teacher.token, undefined]) {
      const refused = await api("/families/me/group-sessions", { token });
      assert.ok([401, 403].includes(refused.status));
    }
  });

  it("is only for a child of the right age", async () => {
    const session = await made();
    // The children here are 9 years old
    const older = await made({
      title: "Older",
      ageBand: "12-14",
      startsAt: new Date(Date.now() + 3 * DAY).toISOString(),
    });
    assert.ok(!(await seen(families[0])).some((open) => open.id === older.id));
    assert.equal((await enroll(older, families[0])).status, 404);
    // Another family's child, with this parent's login
    const mixed = { parent: families[0].parent, child: families[1].child };
    assert.equal((await enroll(session, mixed)).status, 404);
    assert.equal((await leave(session, mixed)).status, 404);
  });

  it("needs consent, and lets a parent leave without it", async () => {
    const session = await made();
    const { parent, child } = families[0];
    await enroll(session, families[0]);
    await consent(parent, child, "withdrawn");
    assert.equal((await act("room", session, families[0])).status, 403);
    // The teacher no longer sees the child
    assert.deepEqual((await mine())[0].children, []);
    assert.equal((await leave(session, families[0])).status, 200);
    assert.equal((await enroll(session, families[0])).status, 403);
  });

  it("refuses a time that is already taken, for the teacher and for the child", async () => {
    const startsAt = new Date(Date.now() + 2 * DAY);
    const session = await made({ startsAt: startsAt.toISOString() });
    const during = new Date(startsAt.getTime() + 44 * MINUTE).toISOString();
    assert.equal((await create({ startsAt: during })).status, 409);
    const right = new Date(startsAt.getTime() + 45 * MINUTE).toISOString();
    assert.equal((await create({ startsAt: right })).status, 201);

    // Another teacher of the same child plans a session at the first one's time
    const second = await makeStaff("teacher");
    await assignTo(second, families[0].child);
    const clash = (await create({ startsAt: during, title: "Clash" }, second)).json.session;
    assert.equal((await enroll(session, families[0])).status, 201);
    assert.equal((await enroll(clash, families[0])).status, 409);
    assert.equal((await leave(session, families[0])).status, 200);
    assert.equal((await enroll(clash, families[0])).status, 201);
  });

  it("gives the link only around its time, to the teacher and to a child with a seat", async () => {
    const session = await made();
    await enroll(session, families[0]);
    const save = (url, who) => teach(`${session.id}/meeting-link`, "PUT", { url }, who);
    assert.equal((await save("https://evil.dev/abc-defg-hij")).status, 400);
    assert.equal((await save(null)).status, 400);
    assert.equal((await save(LINK)).json.session.meetingUrl, LINK);
    const room = (family) => act("room", session, family);

    const early = await room(families[0]);
    assert.deepEqual([early.status, early.json.error], [409, "room_closed"]);
    assert.ok(!JSON.stringify(await seen(families[0])).includes("meet.google"));

    await moveTo(session, new Date(Date.now() + 10 * MINUTE));
    assert.equal((await room(families[0])).json.room.url, LINK);
    assert.equal((await room(families[1])).status, 404);
    assert.equal((await teach(`${session.id}/room`, "POST")).json.room.url, LINK);
    const joins = await AuditEvent.find({ action: "lesson.joined", targetId: session.id }).lean();
    assert.deepEqual(
      joins.map((join) => join.targetType),
      ["GroupSession", "GroupSession"],
    );

    await moveTo(session, new Date(Date.now() - 46 * MINUTE));
    assert.equal((await room(families[0])).status, 404);
    assert.equal((await teach(`${session.id}/room`, "POST")).status, 409);
  });

  it("the teacher cannot cancel in the last 15 minutes", async () => {
    const session = await made();
    await moveTo(session, new Date(Date.now() + 14 * MINUTE));
    const late = await teach(`${session.id}/cancel`, "PATCH");
    assert.deepEqual([late.status, late.json.error], [409, "too_late"]);
    await moveTo(session, new Date(Date.now() + 16 * MINUTE));
    assert.equal((await teach(`${session.id}/cancel`, "PATCH")).status, 200);
  });

  it("tells every parent when the teacher cancels", async () => {
    const session = await made();
    await enroll(session, families[0]);
    await enroll(session, families[1]);
    assert.equal((await teach(`${session.id}/cancel`, "PATCH")).status, 200);

    const notices = await Notification.find({ type: "lesson_cancelled" }).lean();
    assert.deepEqual(
      notices.map((notice) => String(notice.userId)).sort(),
      [families[0].parent.userId, families[1].parent.userId].sort(),
    );
    assert.deepEqual(await seen(families[0]), []);
    assert.equal((await enroll(session, families[2])).status, 404);
    assert.equal((await teach(`${session.id}/cancel`, "PATCH")).status, 404);
    assert.equal(
      await AuditEvent.countDocuments({
        action: "group_session.cancelled",
        targetId: session.id,
      }),
      1,
    );
  });

  it("reminds the families with a seat and the teacher, once each", async () => {
    const { outbox } = await import("../../../src/shared/email/mailer.js");
    const before = outbox.map(({ email }) => email);
    const session = await made();
    // An older session, planned when the link could be left for later
    await GroupSession.updateOne({ _id: session.id }, { $set: { meetingUrl: null } });
    const now = new Date(new Date(session.startsAt).getTime() - 10 * MINUTE);
    assert.equal(await sendLessonReminders(now), 0, "nobody is coming");
    await enroll(session, families[0]);
    await enroll(session, families[1]);
    assert.equal(await sendLessonReminders(new Date(now.getTime() - 6 * MINUTE)), 0);
    assert.equal(await sendLessonReminders(now), 3);
    assert.equal(await sendLessonReminders(now), 0);

    // No link yet, so the emails wait until 5 minutes before; then one to each parent
    // Not the emails of the tests before this one
    const emails = () =>
      outbox.filter(
        ({ email }) =>
          /^Your child's session starts soon/.test(email?.subject) && !before.includes(email),
      );
    assert.equal(emails().length, 0);
    const late = new Date(now.getTime() + 5 * MINUTE);
    await sendLessonReminders(late);
    await sendLessonReminders(late);
    const parents = await User.find({
      _id: { $in: [families[0].parent.userId, families[1].parent.userId] },
    });
    assert.deepEqual(
      emails()
        .map(({ to }) => to)
        .sort(),
      parents.map((user) => user.email).sort(),
    );
    assert.ok(emails()[0].email.text.includes(session.title));
  });

  it("gives the seat back when the assignment ends", async () => {
    const session = await made();
    await enroll(session, families[0]);
    const assignment = await TeacherAssignment.findOne({ childId: families[0].child.id });
    await api(`/admin/teacher-assignments/${assignment._id}/end`, {
      method: "PATCH",
      token: admin.token,
    });
    const [planned] = await mine();
    assert.deepEqual([planned.seatsLeft, planned.children], [2, []]);
    assert.equal((await seen(families[0]))[0].enrolled, false);
  });

  it("also gives back a seat taken before the child was assigned", async () => {
    const family = await makeFamily({ assign: false });
    const session = await made();
    await enroll(session, family);
    await assignTo(teacher, family.child);
    const assignment = await TeacherAssignment.findOne({ childId: family.child.id });
    await api(`/admin/teacher-assignments/${assignment._id}/end`, {
      method: "PATCH",
      token: admin.token,
    });
    const [planned] = await mine();
    assert.deepEqual([planned.seatsLeft, planned.children], [2, []]);
  });

  it("keeps each teacher to their own sessions, and others out", async () => {
    const session = await made();
    const other = await makeStaff("teacher");
    assert.deepEqual(await mine(other), []);
    assert.equal((await teach(`${session.id}/cancel`, "PATCH", undefined, other)).status, 404);
    assert.equal((await teach(`${session.id}/room`, "POST", undefined, other)).status, 404);
    const link = { url: LINK };
    assert.equal((await teach(`${session.id}/meeting-link`, "PUT", link, other)).status, 404);
    assert.equal((await create({}, families[0].parent)).status, 403);
    assert.equal((await teach("not-an-id/cancel", "PATCH")).status, 404);
  });

  it("takes up to 100 seats", async () => {
    const session = await made({
      seats: 100,
      startsAt: new Date(Date.now() + 40 * DAY).toISOString(),
    });
    assert.deepEqual([session.seats, session.seatsLeft], [100, 100]);
  });

  it("refuses a bad plan", async () => {
    for (const extra of [
      { title: " " },
      { meetingUrl: undefined },
      { meetingUrl: null },
      { subject: "math" },
      { ageBand: "3-5" },
      { startsAt: "tomorrow" },
      { startsAt: "2026-12-20T16:00:00" },
      { startsAt: new Date(Date.now() - MINUTE).toISOString() },
      { startsAt: new Date(Date.now() + 91 * DAY).toISOString() },
      { minutes: 10 },
      { seats: 1 },
      { seats: 101 },
      { teacherId: admin.id },
    ]) {
      assert.equal((await create(extra)).status, 400, JSON.stringify(extra));
    }
  });
});
