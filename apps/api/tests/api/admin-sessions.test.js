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
    [done, "past"],
    [cancelled, "cancelled"],
    [upcoming, "upcoming"],
  ]) {
    const { session, activity } = (await read("/" + g.id)).json;
    assert.equal(session.state, state);
    assert.equal(session.recordingUrl, null);
    assert.equal(session.meeting, "unavailable");
    assert.equal((await open(g.id)).status, 409);
    assert.ok(activity.some((e) => e.event === "created"));
    if (g === cancelled) assert.ok(activity.some((e) => e.event === "cancelled"));
  }
  assert.equal((await read("?state=completed")).json.filtered, 0);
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
    ["upcoming", "cancelled", "past"],
  );
  assert.equal((await open(weekly[1].id)).status, 409);
});
