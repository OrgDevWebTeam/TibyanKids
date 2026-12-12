// The video room of a weekly lesson (BE-09): only that booking's two sides get the room
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";

// Jitsi is on in this file. Settings are read once, when the app is first imported.
const SECRET = randomBytes(32).toString("hex");
process.env.JITSI_DOMAIN = "meet.test.dev";
process.env.JITSI_APP_ID = "tibyan";
process.env.JITSI_APP_SECRET = SECRET;

const { startTestApp, stopTestApp, api, registerParent, createChild, makeStaff } =
  await import("../helpers/api.js");
const { default: AuditEvent } = await import("../../src/Models/AuditEvent.js");
const { default: Booking } = await import("../../src/Models/Booking.js");
const { default: TeacherAssignment } = await import("../../src/Models/TeacherAssignment.js");
const { default: TeacherAvailability } = await import("../../src/Models/TeacherAvailability.js");
const { default: User } = await import("../../src/Models/User.js");
const { roomName } = await import("../../src/teaching/lessonRoom.js");

const MINUTE = 60 * 1000;
const clock = (minute) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** A weekly slot (UTC, the default family time zone) whose room is open right now. */
function openSlot() {
  const now = new Date();
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  let start = Math.floor(minute / 30) * 30;
  let weekday = now.getUTCDay();
  // Too close to its end: take the next lesson, which opens 10 minutes early
  if (start + 30 - minute < 3) {
    start += 30;
    if (start === 1440) [start, weekday] = [0, (weekday + 1) % 7];
  }
  return { weekday, start: clock(start) };
}

describe("lesson rooms (BE-09)", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let otherParent;
  let child;

  before(async () => {
    await startTestApp();
    await Booking.init();
    await TeacherAssignment.init();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [Booking, TeacherAssignment, TeacherAvailability]) {
      await Model.deleteMany({});
    }
    await AuditEvent.collection.deleteMany({});
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    otherParent = await registerParent();
    child = await activeChild(parent);
  });

  async function activeChild(owner) {
    const made = await createChild(owner.token);
    await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    return made;
  }

  /** Assigns the teacher, opens every hour of the week, and books a lesson. */
  async function lesson(slot = openSlot(), c = child, owner = parent) {
    // Already assigned (409) is fine: the active assignment is read back below
    await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: c.id },
    });
    await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: {
        windows: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          start: "00:00",
          end: "24:00",
        })),
      },
    });
    const booked = await api(`/children/${c.id}/bookings`, {
      method: "POST",
      token: owner.token,
      body: { teacherId: teacher.id, ...slot },
    });
    assert.equal(booked.status, 201);
    const assignment = await TeacherAssignment.findOne({ childId: c.id, status: "active" });
    return { booking: booked.json.booking, assignmentId: String(assignment._id) };
  }

  const parentRoom = (bookingId, owner = parent, c = child) =>
    api(`/children/${c.id}/bookings/${bookingId}/room`, { method: "POST", token: owner.token });
  const teacherRoom = (bookingId, who = teacher) =>
    api(`/teacher/bookings/${bookingId}/room`, { method: "POST", token: who.token });

  it("gives the parent and the teacher a token for that room only, until the lesson ends", async () => {
    const { booking } = await lesson();

    const forChild = await parentRoom(booking.id);
    assert.equal(forChild.status, 200);
    const forTeacher = await teacherRoom(booking.id);
    assert.equal(forTeacher.status, 200);

    for (const [res, moderator] of [
      [forChild, false],
      [forTeacher, true],
    ]) {
      const { room } = res.json;
      assert.equal(room.domain, "meet.test.dev");
      assert.equal(room.room, roomName(booking.id));
      const claims = jwt.verify(room.token, SECRET, { algorithms: ["HS256"], audience: "jitsi" });
      assert.equal(claims.room, room.room);
      assert.notEqual(claims.room, "*");
      assert.equal(claims.iss, "tibyan");
      assert.equal(claims.sub, "meet.test.dev");
      assert.equal(claims.context.user.moderator, moderator);
      assert.ok(claims.exp * 1000 > Date.now());
      assert.ok(claims.exp * 1000 - Date.now() <= 40 * MINUTE);
      assert.ok(claims.nbf * 1000 <= Date.now());
      // A token made with another secret is not accepted by Jitsi
      assert.throws(() => jwt.verify(room.token, randomBytes(32).toString("hex")));
    }
    // Both joins are audited. The teacher's past lessons read these fields to say who joined.
    const joins = await AuditEvent.find({ action: "lesson.joined" }).lean();
    assert.equal(joins.length, 2);
    assert.deepEqual(joins.map((join) => join.actorRole).sort(), ["parent", "teacher"]);
    for (const join of joins) {
      assert.equal(join.targetType, "Booking");
      assert.equal(String(join.targetId), booking.id);
    }
  });

  it("gives each booking its own room that cannot be guessed", async () => {
    const { booking } = await lesson();
    assert.match(roomName(booking.id), /^tibyan-[0-9a-f]{32}$/);
    assert.ok(!roomName(booking.id).includes(booking.id));
    const another = randomBytes(12).toString("hex");
    assert.notEqual(roomName(booking.id), roomName(another));
    // The same booking always has the same room, every week
    assert.equal(roomName(booking.id), roomName(booking.id));
  });

  it("is closed outside the lesson time, and says when it opens", async () => {
    const today = new Date().getUTCDay();
    const { booking } = await lesson({ weekday: (today + 3) % 7, start: "10:00" });
    const res = await parentRoom(booking.id);
    assert.equal(res.status, 409);
    assert.equal(res.json.error, "room_closed");
    assert.ok(new Date(res.json.opensAt) > new Date());
    assert.equal((await teacherRoom(booking.id)).status, 409);
    assert.equal(await AuditEvent.countDocuments({ action: "lesson.joined" }), 0);
  });

  it("nobody else gets the room", async () => {
    const { booking } = await lesson();
    // Another family, also through their own child
    assert.equal((await parentRoom(booking.id, otherParent)).status, 404);
    const theirs = await activeChild(otherParent);
    assert.equal((await parentRoom(booking.id, otherParent, theirs)).status, 404);
    // Another teacher, and a teacher using the parent route
    assert.equal((await teacherRoom(booking.id, otherTeacher)).status, 404);
    assert.equal((await parentRoom(booking.id, teacher)).status, 403);
    // A parent using the teacher route, and an admin
    assert.equal((await teacherRoom(booking.id, parent)).status, 403);
    assert.equal((await teacherRoom(booking.id, admin)).status, 403);
    assert.equal((await teacherRoom("not-an-id")).status, 404);
    // A second teacher of the same child still cannot enter this teacher's lesson
    await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: otherTeacher.id, childId: child.id },
    });
    assert.equal((await teacherRoom(booking.id, otherTeacher)).status, 404);
  });

  it("closes for good when the lesson is cancelled or the assignment ends", async () => {
    const first = await lesson();
    await api(`/children/${child.id}/bookings/${first.booking.id}/cancel`, {
      method: "PATCH",
      token: parent.token,
    });
    assert.equal((await parentRoom(first.booking.id)).status, 404);
    assert.equal((await teacherRoom(first.booking.id)).status, 404);

    const second = await lesson();
    await api(`/admin/teacher-assignments/${second.assignmentId}/end`, {
      method: "PATCH",
      token: admin.token,
    });
    assert.equal((await parentRoom(second.booking.id)).status, 404);
    assert.equal((await teacherRoom(second.booking.id)).status, 404);
  });

  it("closes while the teacher is suspended or the consent is withdrawn", async () => {
    const { booking } = await lesson();
    await User.updateOne({ _id: teacher.id }, { status: "suspended" });
    assert.equal((await parentRoom(booking.id)).status, 404);
    await User.updateOne({ _id: teacher.id }, { status: "active" });

    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "withdrawn", policyVersion: "v1" },
    });
    assert.equal((await parentRoom(booking.id)).status, 403);
    assert.equal((await teacherRoom(booking.id)).status, 404);
  });
});
