import { it, after } from "node:test";
import assert from "node:assert/strict";
import {
  startTestApp,
  stopTestApp,
  api,
  makeStaff,
  createChild,
  registerParent,
} from "../helpers/api.js";
import User from "../../src/Models/User.js";
import GroupSession from "../../src/Models/GroupSession.js";
import GroupEnrollment from "../../src/Models/GroupEnrollment.js";
import Booking from "../../src/Models/Booking.js";
import TeacherAssignment from "../../src/Models/TeacherAssignment.js";
import AuditEvent from "../../src/Models/AuditEvent.js";
await startTestApp();
after(stopTestApp);
const admin = await makeStaff("platform_admin");
const teacher = await makeStaff("teacher");
await User.updateOne({ _id: teacher.id }, { name: "Test Instructor" });
const parent = await registerParent();
const child = await createChild(parent.token);
await api("/consents", {
  method: "POST",
  token: parent.token,
  body: { childId: child.id, status: "granted", policyVersion: "v1" },
});
const relation = { childId: child.id, teacherId: teacher.id, familyId: parent.familyId };
const assignment = await TeacherAssignment.create({ ...relation, assignedBy: admin.id });
const member = { ...relation, assignmentId: assignment._id };
const now = new Date();
const link = "https://meet.google.com/abc-defg-hij";
const group = (title, offset, extra = {}) =>
  GroupSession.create({
    teacherId: teacher.id,
    title,
    subject: "arabic",
    startsAt: new Date(+now + offset * 60000),
    endsAt: new Date(+now + (offset + 30) * 60000),
    minutes: 30,
    seats: 8,
    ...extra,
  });
const live = await group("Arabic workshop", -2, { meetingUrl: link });
const upcoming = await group("Reading group", 90);
const done = await group("Reading history", -90, {
  meetingUrl: "https://meet.google.com/xyz-abcd-xyz",
});
const cancelled = await group("Cancelled lesson", 120, {
  status: "cancelled",
  cancelledAt: now,
  meetingUrl: link,
});
await GroupEnrollment.create({ ...member, sessionId: upcoming._id, enrolledBy: parent.userId });
const booking = await Booking.create({
  ...member,
  bookedBy: parent.userId,
  topic: "Weekly reading",
  weekday: (now.getUTCDay() + 2) % 7,
  start: 660,
  minutes: 30,
  timeZone: "UTC",
  meetingUrl: "https://meet.google.com/abc-abcd-abc",
});
const read = (suffix = "", actor = admin, method = "GET") =>
  api("/admin/sessions" + suffix, { token: actor.token, method });
const open = (id) => read("/" + id + "/room", admin, "POST");
it("scopes list, detail and room to administrators", async () => {
  for (const actor of [teacher, parent]) {
    for (const [path, verb] of [
      ["", "GET"],
      ["/" + live.id, "GET"],
      ["/" + live.id + "/room", "POST"],
    ]) {
      assert.equal((await read(path, actor, verb)).status, 403);
    }
  }
  assert.equal((await api("/admin/sessions")).status, 401);
  assert.equal((await read("/unknown")).status, 404);
  assert.equal((await read("?state=invalid")).status, 400);
  assert.equal((await read("?page=-2")).status, 400);
});
it("combines real occurrences and groups, counts seats and filters before paging", async () => {
  const all = (await read()).json;
  assert.equal(all.total, 5);
  assert.equal(all.items[0].state, "live");
  assert.equal(all.items.find((i) => i.id === upcoming.id).children, 1);
  assert.equal(all.items.find((i) => i.id === live.id).children, 0);
  for (const value of [
    link,
    parent.userId,
    child.id,
    parent.familyId,
    teacher.id,
    "meetingUrl",
    "assignmentId",
  ])
    assert.ok(!JSON.stringify(all).includes(value));
  const page = (await read("?teacher=INSTR&title=reading&state=upcoming&limit=1&page=2")).json;
  assert.deepEqual([page.total, page.filtered, page.pages, page.items.length], [5, 2, 2, 1]);
  assert.equal(page.items[0].type, "individual");
  const detail = (await read("/" + page.items[0].id)).json;
  assert.equal(detail.session.title, "Weekly reading");
  assert.equal(detail.session.children, 1);
  assert.equal(detail.session.meeting, "scheduled");
  assert.equal((await open(detail.session.id)).status, 409);
  assert.equal((await read("?teacher=.*")).json.filtered, 0);
});
it("distinguishes elapsed time, cancellation and missing links without inventing recordings", async () => {
  for (const [g, state] of [
    [done, "completed"],
    [cancelled, "cancelled"],
    [upcoming, "upcoming"],
  ]) {
    const { session, activity } = (await read("/" + g.id)).json;
    assert.equal(session.state, state);
    assert.equal(session.recordingUrl, null);
    assert.equal(session.meeting, g === done ? "historical" : "unavailable");
    assert.equal((await open(g.id)).status, 409);
    assert.ok(activity.some((e) => e.event === "created"));
    if (g === cancelled) assert.ok(activity.some((e) => e.event === "cancelled"));
  }
  assert.equal((await read("?state=completed")).json.filtered, 1);
});
const history = (id, kind = "meeting", actor = admin) =>
  read("/" + id + "/links/" + kind, actor, "POST");
it("uses the exact half-open interval in a booking timezone", async () => {
  const { sessionState } = await import("../../src/controllers/adminSessionsController.js");
  const { lessonTimes } = await import("../../src/teaching/lessonRoom.js");
  const { startsAt, closesAt: endsAt } = lessonTimes(
    { timeZone: "Asia/Amman", start: 60, minutes: 30 },
    "2026-12-17",
  );
  assert.equal(startsAt.toISOString(), "2026-12-16T22:00:00.000Z");
  for (const [at, expected] of [
    [+startsAt - 1, "upcoming"],
    [startsAt, "live"],
    [+endsAt - 1, "live"],
    [endsAt, "completed"],
    [+endsAt + 1, "completed"],
  ]) {
    assert.equal(sessionState({ startsAt, endsAt }, false, new Date(at)), expected);
    assert.equal(sessionState({ startsAt, endsAt }, true, new Date(at)), "cancelled");
  }
  assert.equal((await read("?state=past")).status, 400);
});
it("audits historical links separately, checks both authorizations and never substitutes Meet", async (t) => {
  const { default: app } = await import("../../src/app.js");
  t.after(() => {
    delete app.locals.sessionRecordings;
  });
  for (const actor of [teacher, parent])
    for (const kind of ["meeting", "recording"])
      assert.equal((await history(done.id, kind, actor)).status, 403);
  for (const g of [cancelled, live, upcoming]) assert.equal((await history(g.id)).status, 409);
  assert.equal((await history(done.id, "recording")).status, 404);
  const recording = "https://playback.example.org/private/lesson";
  let value = recording;
  app.locals.sessionRecordings = {
    origins: new Set(["https://playback.example.org"]),
    authorizedLinks(actor, ids) {
      assert.equal(String(actor._id), admin.id);
      return new Map(ids.filter((id) => id === done.id).map((id) => [id, value]));
    },
  };
  const detail = (await read("/" + done.id)).json;
  assert.equal(detail.session.recordingAvailable, true);
  assert.equal((await read("?state=completed")).json.items[0].recordingAvailable, true);
  // Nothing of the recording's address, not even its site
  assert.doesNotMatch(JSON.stringify(detail), /playback/);
  assert.equal((await history(done.id)).json.url, done.meetingUrl);
  assert.equal((await history(done.id, "recording")).json.url, recording);
  const logs = await AuditEvent.find({
    action: "session.link_accessed",
    targetId: done._id,
  }).lean();
  assert.equal(logs.length, 2);
  assert.ok(!JSON.stringify(logs).includes("https://"));
  for (value of [
    link,
    "javascript:alert(1)",
    "https://evil.example.org/x",
    "https://user@playback.example.org/x",
    null,
  ])
    assert.equal((await history(done.id, "recording")).status, 404);
  const edited = await api("/teacher/group-sessions/" + done.id + "/meeting-link", {
    token: teacher.token,
    method: "PUT",
    body: { url: "https://meet.google.com/new-link-now" },
  });
  assert.equal(edited.status, 200);
  assert.equal((await history(done.id)).json.url, done.meetingUrl);
  assert.equal(edited.json.session.meetingHistory, undefined);
});
it("audits authorized room release and returns only safe activity summaries", async () => {
  const r = await open(live.id);
  assert.equal(r.json.room.url, link);
  assert.ok(
    await AuditEvent.exists({ action: "lesson.joined", actorId: admin.id, targetId: live._id }),
  );
  await api("/teacher/group-sessions/" + live.id + "/room", {
    token: teacher.token,
    method: "POST",
  });
  const detail = (await read("/" + live.id)).json;
  assert.ok(detail.activity.some((a) => a.event === "teacherAccess"));
  assert.ok(!JSON.stringify(detail).includes(teacher.id));
  await GroupEnrollment.create({ ...member, sessionId: live._id, enrolledBy: parent.userId });
  assert.equal((await open(live.id)).status, 200);
  await TeacherAssignment.updateOne({ _id: assignment._id }, { status: "ended" });
  assert.equal((await open(live.id)).status, 404);
  await TeacherAssignment.updateOne({ _id: assignment._id }, { status: "active" });
  await User.updateOne({ _id: teacher.id }, { status: "suspended" });
  assert.equal((await open(live.id)).status, 404);
});
it("keeps historical weekly dates and handles single-date skips", async () => {
  const date = (await read("?title=Weekly")).json.items[0].id.split("_")[1];
  await Booking.collection.updateOne(
    { _id: booking._id },
    {
      $set: {
        createdAt: new Date(+now - 8 * 86400000),
        skipped: [{ date, at: now, by: "teacher" }],
      },
    },
  );
  const weekly = (await read("?title=weekly")).json.items;
  assert.deepEqual(
    weekly.map((i) => i.state),
    ["upcoming", "cancelled", "completed"],
  );
  assert.equal((await open(weekly[1].id)).status, 409);
  assert.equal((await history(weekly[1].id)).status, 409);
  assert.equal((await history(weekly[2].id)).json.url, booking.meetingUrl);
  await User.updateOne({ _id: teacher.id }, { status: "active" });
  const edit = await api("/teacher/bookings/" + booking.id + "/meeting-link", {
    token: teacher.token,
    method: "PUT",
    body: { url: "https://meet.google.com/def-ghij-klm" },
  });
  assert.equal(edit.status, 200);
  assert.equal((await history(weekly[2].id)).json.url, booking.meetingUrl);
  assert.equal((await history(weekly[0].id)).status, 409);
});
it("leaves out requests, and dates before the first lesson or the teacher's answer", async () => {
  const day = (offset) => new Date(+now + offset * 86400000).toISOString().slice(0, 10);
  const weekday = (now.getUTCDay() + 3) % 7;
  const request = await Booking.create({
    ...relation,
    bookedBy: parent.userId,
    topic: "Asked lesson",
    weekday,
    start: 600,
    minutes: 45,
    timeZone: "UTC",
    startsOn: day(10),
    approval: "pending",
  });
  const listed = async () => (await read("?title=Asked")).json.items;
  assert.deepEqual(await listed(), []);
  assert.equal((await read("/" + request.id + "_" + day(10))).status, 404);

  const set = (fields) => Booking.collection.updateOne({ _id: request._id }, { $set: fields });
  await set({ approval: "accepted", acceptedAt: now });
  assert.deepEqual(
    (await listed()).map((item) => item.id),
    [request.id + "_" + day(10)],
  );

  // Asked two weeks ago, accepted now: the dates that went by in between had no lesson
  await set({ startsOn: null, createdAt: new Date(+now - 15 * 86400000) });
  assert.deepEqual(
    (await listed()).map((item) => item.state),
    ["upcoming"],
  );

  // Declined: it never was a session
  await set({ approval: "pending", status: "cancelled", cancelledAt: now });
  assert.deepEqual(await listed(), []);
});
it("opens the room of a first lesson, before the child is assigned", async () => {
  const other = await makeStaff("teacher");
  // Today from midnight to midnight, so the room is open at any hour the tests run
  const first = await Booking.create({
    childId: child.id,
    familyId: parent.familyId,
    teacherId: other.id,
    bookedBy: parent.userId,
    topic: "First lesson",
    weekday: now.getUTCDay(),
    start: 0,
    minutes: 1440,
    timeZone: "UTC",
    meetingUrl: "https://meet.google.com/aaa-bbbb-ccc",
  });
  const yesterday = new Date(+now - 86400000);
  await Booking.collection.updateOne(
    { _id: first._id },
    { $set: { createdAt: yesterday, acceptedAt: yesterday } },
  );
  const key = first.id + "_" + new Date().toISOString().slice(0, 10);
  assert.equal((await open(key)).json.room?.url, first.meetingUrl);
  await User.updateOne({ _id: other.id }, { status: "suspended" });
  assert.equal((await open(key)).status, 404);
});
