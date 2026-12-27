// A teacher cancels one of their own weekly lessons (BE-08 follow-up for FE-08). The parent is told
// in the app, the cancel is audited, and the teacher can then change their hours.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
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
import Notification from "../../../src/features/accounts/models/Notification.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherAvailability from "../../../src/features/teaching/models/TeacherAvailability.js";

const oid = (id) => new mongoose.Types.ObjectId(id);
const MONDAY_AFTERNOON = [{ weekday: 1, start: "15:00", end: "18:00" }];
const TUESDAY_ONLY = [{ weekday: 2, start: "15:00", end: "18:00" }];

/** More than a week away, so a cancel is in time whatever minute the tests run. */
function mondayAfterNext() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + ((8 - date.getUTCDay()) % 7 || 7) + 7);
  return date.toISOString().slice(0, 10);
}

describe("a teacher cancels a weekly lesson", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;
  let booking;

  before(async () => {
    await startTestApp();
    await Booking.init();
    await TeacherAssignment.init();
    await TeacherAvailability.init();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [Booking, TeacherAssignment, TeacherAvailability, Notification]) {
      await Model.deleteMany({});
    }
    // The model refuses deletes (the log is append-only), so the test clears the collection itself
    await AuditEvent.collection.deleteMany({});

    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await createChild(parent.token);
    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(consent.status, 201);

    const assigned = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: child.id },
    });
    assert.equal(assigned.status, 201);
    assert.equal((await setHours(MONDAY_AFTERNOON)).status, 200);

    const booked = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday: 1, start: "16:00", startsOn: mondayAfterNext() },
    });
    assert.equal(booked.status, 201);
    booking = booked.json.booking;
  });

  const setHours = (windows, who = teacher) =>
    api("/teacher/availability", { method: "PUT", token: who.token, body: { windows } });
  const cancel = (id = booking.id, token = teacher.token) =>
    api(`/teacher/bookings/${id}/cancel`, { method: "PATCH", token });

  it("cancels the teacher's own lesson", async () => {
    const res = await cancel();
    assert.equal(res.status, 200);
    assert.equal(res.json.booking.status, "cancelled");

    const saved = await Booking.findById(booking.id).lean();
    assert.equal(saved.status, "cancelled");
    assert.equal(saved.cancelReason, "teacher");
    assert.ok(saved.cancelledAt instanceof Date);
  });

  it("tells the parent in the app", async () => {
    await cancel();
    const notes = await Notification.find({ userId: oid(parent.userId) }).lean();
    assert.equal(notes.length, 1);
    assert.equal(notes[0].type, "lesson_cancelled");
    assert.equal(String(notes[0].childId), child.id);
    assert.match(notes[0].title.en, /cancelled/);
  });

  it("writes the cancel to the audit log", async () => {
    await cancel();
    const events = await AuditEvent.find({ action: "booking.cancelled" }).lean();
    assert.equal(events.length, 1);
    assert.equal(String(events[0].targetId), booking.id);
    assert.equal(String(events[0].actorId), teacher.id);
  });

  it("records the lesson from the request to the messages, without what was written", async () => {
    const more = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday: 1, start: "17:00", startsOn: mondayAfterNext() },
      keepPending: true,
    });
    assert.equal(more.status, 201);
    const { id } = more.json.booking;
    const accepted = await api(`/teacher/bookings/${id}/accept`, {
      method: "PATCH",
      token: teacher.token,
      body: { title: "Private topic", url: "https://meet.google.com/abc-defg-hij" },
    });
    assert.equal(accepted.status, 200);
    const by = { method: "PATCH", token: parent.token };
    assert.equal((await api(`/children/${child.id}/bookings/${id}/cancel`, by)).status, 200);

    const events = await AuditEvent.find({ targetId: oid(id) })
      .sort({ _id: 1 })
      .lean();
    assert.deepEqual(
      events.map((event) => [event.action, String(event.actorId)]),
      [
        ["booking.requested", parent.userId],
        ["booking.accepted", teacher.id],
        ["booking.cancelled", parent.userId],
      ],
    );
    assert.doesNotMatch(JSON.stringify(events), /Private topic|meet\.google/);
    assert.equal(await AuditEvent.countDocuments({ action: "teacher.availability_updated" }), 1);
  });

  it("cannot cancel another teacher's lesson", async () => {
    const res = await cancel(booking.id, otherTeacher.token);
    assert.equal(res.status, 404);
    assert.equal((await Booking.findById(booking.id).lean()).status, "active");
    assert.equal(await Notification.countDocuments({ type: "lesson_cancelled" }), 0);
  });

  it("gives 404 for a lesson that is already cancelled, or an unknown or invalid id", async () => {
    assert.equal((await cancel()).status, 200);
    assert.equal((await cancel()).status, 404);
    assert.equal((await cancel(String(new mongoose.Types.ObjectId()))).status, 404);
    assert.equal((await cancel("not-an-id")).status, 404);
    // One cancel, told to both: the parent and the teacher
    assert.equal(await Notification.countDocuments({ type: "lesson_cancelled" }), 2);
  });

  it("is for teachers only", async () => {
    assert.equal((await cancel(booking.id, parent.token)).status, 403);
    assert.equal(
      (await api(`/teacher/bookings/${booking.id}/cancel`, { method: "PATCH" })).status,
      401,
    );
    assert.equal((await Booking.findById(booking.id).lean()).status, "active");
  });

  it("lets the teacher change their hours once the lesson is cancelled", async () => {
    // The Monday lesson is outside the new hours, so the change is refused first
    assert.equal((await setHours(TUESDAY_ONLY)).status, 409);
    assert.equal((await cancel()).status, 200);
    assert.equal((await setHours(TUESDAY_ONLY)).status, 200);
  });
});
