// A parent's booking is a request until the teacher accepts it in Reserved sessions, with a title
// and a live link (and a note for the parent if they want), or declines it. A lesson is 45 minutes
// live inside an hour's slot, and the teacher is busy for the whole hour.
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

// The app's defaults, which the helper sets back to 30 for the older lesson tests. Set before the
// app and the models are loaded, because shared/settings/env.js reads them on import.
process.env.BOOKING_MINUTES = "60";
process.env.LESSON_MINUTES = "45";
const { default: Booking } = await import("../../../src/features/teaching/models/Booking.js");
const { default: GroupSession } =
  await import("../../../src/features/teaching/models/GroupSession.js");
const { default: Notification } =
  await import("../../../src/features/accounts/models/Notification.js");
const { default: TeacherAssignment } =
  await import("../../../src/features/teaching/models/TeacherAssignment.js");
const { default: TeacherAvailability } =
  await import("../../../src/features/teaching/models/TeacherAvailability.js");
const { assignStartedLessons } =
  await import("../../../src/features/teaching/services/assignAtStart.js");

const LINK = "https://meet.google.com/abc-defg-hij";

describe("booking requests", () => {
  let teacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await Booking.init();
    await TeacherAssignment.init();
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [Booking, TeacherAssignment, TeacherAvailability, GroupSession]) {
      await Model.deleteMany({});
    }
    await Notification.collection.deleteMany({});
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    const made = await createChild(parent.token);
    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(consent.status, 201);
    child = made;
    // Monday 15:00 to 18:00: three one-hour slots
    const hours = await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: { windows: [{ weekday: 1, start: "15:00", end: "18:00" }] },
    });
    assert.equal(hours.status, 200);
  });

  const request = (body = {}) =>
    api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday: 1, start: "16:00", ...body },
      keepPending: true,
    });
  const answer = (id, action, body) =>
    api(`/teacher/bookings/${id}/${action}`, { method: "PATCH", token: teacher.token, body });
  const teachers = async () =>
    (await api(`/children/${child.id}/teachers`, { token: parent.token })).json;

  it("offers 45-minute lessons on the hour, and the whole hour must be free", async () => {
    const list = await teachers();
    assert.equal(list.bookingMinutes, 45);
    assert.equal(list.slotMinutes, 60);
    const starts = list.teachers[0].freeSlots.map((slot) => slot.start);
    assert.deepEqual([...new Set(starts)].sort(), ["15:00", "16:00", "17:00"]);

    const res = await request();
    assert.equal(res.status, 201);
    assert.equal(res.json.booking.minutes, 45);
    assert.equal(res.json.booking.end, "16:45");
    // The lesson is 45 minutes, but the teacher is busy for the whole hour: nothing can start in it
    assert.equal((await request({ start: "16:30" })).status, 409);
    assert.equal((await request({ start: "15:20" })).status, 409);
    const after = (await teachers()).teachers[0];
    assert.ok(after.busySlots.some((slot) => slot.start === "16:00"));
  });

  it("is a request: it holds the time, but has no room until the teacher accepts", async () => {
    const { booking } = (await request()).json;
    assert.equal(booking.approval, "pending");
    assert.equal(booking.nextLesson, null);

    // The time is taken for everyone else while the teacher decides
    const busy = (await teachers()).teachers[0].busySlots.map((slot) => slot.start);
    assert.ok(busy.includes("16:00"));

    const mine = await api("/teacher/bookings", { token: teacher.token });
    assert.equal(mine.json.bookings[0].approval, "pending");

    const room = await api(`/teacher/bookings/${booking.id}/room`, {
      method: "POST",
      token: teacher.token,
    });
    assert.equal(room.status, 404);
  });

  it("carries the parent's subject and note to the teacher", async () => {
    const parentNote = "She is shy at first.";
    const res = await request({ subject: "arabic", parentNote: `  ${parentNote} ` });
    assert.equal(res.status, 201);
    const mine = (await api("/teacher/bookings", { token: teacher.token })).json.bookings[0];
    assert.deepEqual([mine.subject, mine.parentNote], ["arabic", parentNote]);
    const theirs = await api(`/children/${child.id}/bookings`, { token: parent.token });
    assert.equal(theirs.json.bookings[0].parentNote, parentNote);
    const notices = await Notification.find({}).lean();
    assert.ok(!JSON.stringify(notices).includes(parentNote));
    assert.equal((await request({ start: "15:00", parentNote: "x".repeat(501) })).status, 400);
  });

  it("is accepted with a title and a live link, and the parent is told with the note", async () => {
    const { booking } = (await request()).json;
    assert.equal((await answer(booking.id, "accept", { url: LINK })).status, 400);
    assert.equal((await answer(booking.id, "accept", { title: "Al-Fatiha" })).status, 400);

    const res = await answer(booking.id, "accept", {
      title: "Al-Fatiha",
      url: LINK,
      note: "Please have the Mushaf ready.",
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.booking.approval, "accepted");
    assert.equal(res.json.booking.title, "Al-Fatiha");
    assert.equal(res.json.booking.acceptNote, "Please have the Mushaf ready.");
    assert.equal(res.json.booking.hasMeetingLink, true);
    assert.equal(res.json.booking.nextLesson.topic, "Al-Fatiha");

    const [notice] = await Notification.find({ userId: parent.userId, type: "lesson_accepted" });
    assert.match(notice.title.en, /accepted the lesson "Al-Fatiha"/);
    assert.equal(notice.details.en, "Please have the Mushaf ready.");

    // Only once
    assert.equal((await answer(booking.id, "accept", { title: "x", url: LINK })).status, 404);
  });

  it("is declined: the time is free again, and the parent is told", async () => {
    const { booking } = (await request()).json;
    const res = await answer(booking.id, "decline");
    assert.equal(res.status, 200);
    assert.equal(res.json.booking.status, "cancelled");

    const free = (await teachers()).teachers[0].freeSlots.map((slot) => slot.start);
    assert.ok(free.includes("16:00"));
    assert.equal(
      await Notification.countDocuments({ userId: parent.userId, type: "lesson_cancelled" }),
      1,
    );
    // The child no longer has the teacher the request gave them
    assert.equal(await TeacherAssignment.isAssigned(teacher.id, child.id), false);
  });

  it("only the request's own teacher answers it", async () => {
    const { booking } = (await request()).json;
    const other = await makeStaff("teacher");
    const res = await api(`/teacher/bookings/${booking.id}/accept`, {
      method: "PATCH",
      token: other.token,
      body: { title: "x", url: LINK },
    });
    assert.equal(res.status, 404);
    assert.equal(
      (
        await api(`/teacher/bookings/${booking.id}/decline`, {
          method: "PATCH",
          token: parent.token,
        })
      ).status,
      403,
    );
  });

  it("keeps the teacher busy for the whole hour: no group session at :45", async () => {
    const { booking } = (await request()).json;
    await answer(booking.id, "accept", { title: "Al-Fatiha", url: LINK });
    const { nextLesson } = (await api(`/children/${child.id}/bookings`, { token: parent.token }))
      .json.bookings[0];
    const startsAt = new Date(new Date(nextLesson.startsAt).getTime() + 45 * 60 * 1000);
    const res = await api("/teacher/group-sessions", {
      method: "POST",
      token: teacher.token,
      body: {
        title: "Group",
        meetingUrl: "https://meet.google.com/grp-grou-pgr",
        subject: "quran",
        startsAt: startsAt.toISOString(),
        minutes: 15,
        seats: 4,
      },
    });
    assert.equal(res.status, 409);
  });

  it("the parent can withdraw a request at any time, and both sides are told", async () => {
    const { booking } = (await request()).json;
    const res = await api(`/children/${child.id}/bookings/${booking.id}/cancel`, {
      method: "PATCH",
      token: parent.token,
    });
    assert.equal(res.status, 200);
    const told = await Notification.find({ type: "lesson_cancelled" }).lean();
    assert.deepEqual(
      told.map((notice) => String(notice.userId)).sort(),
      [String(parent.userId), String(teacher.id)].sort(),
    );
    const mine = await api("/teacher/bookings", { token: teacher.token });
    assert.equal(mine.json.bookings.length, 0);
  });

  it("when the teacher cancels, both sides are told and it is gone for both", async () => {
    // Weeks away, so it is in time whatever minute the tests run
    const { booking } = (await request({ startsOn: monday(2) })).json;
    await answer(booking.id, "accept", { title: "Al-Fatiha", url: LINK });
    assert.equal((await answer(booking.id, "cancel")).status, 200);
    const told = await Notification.find({ type: "lesson_cancelled" }).lean();
    assert.deepEqual(
      told.map((notice) => String(notice.userId)).sort(),
      [String(parent.userId), String(teacher.id)].sort(),
    );
    const theirs = await api(`/children/${child.id}/bookings`, { token: parent.token });
    assert.equal(theirs.json.bookings.length, 0);
    const mine = await api("/teacher/bookings", { token: teacher.token });
    assert.equal(mine.json.bookings.length, 0);
  });

  it("assigns the child to the teacher the moment the first session starts", async () => {
    const { booking } = (await request()).json;
    await answer(booking.id, "accept", { title: "Al-Fatiha", url: LINK });
    // The teacher reaches the child for this booking only: not a student yet
    assert.equal(await TeacherAssignment.isAssigned(teacher.id, child.id), false);
    const mine = await api("/teacher/bookings", { token: teacher.token });
    assert.equal(mine.json.bookings[0].child.id, child.id);
    const students = await api("/teacher/children", { token: teacher.token });
    assert.equal(students.json.children.length, 0);

    // Before the lesson nothing happens
    assert.equal(await assignStartedLessons(), 0);

    const { nextLesson } = (await api(`/children/${child.id}/bookings`, { token: parent.token }))
      .json.bookings[0];
    const after = new Date(nextLesson.startsAt);
    assert.equal(await assignStartedLessons(new Date(after.getTime() - 1000)), 0);
    assert.equal(await assignStartedLessons(after), 1);
    assert.equal(await TeacherAssignment.isAssigned(teacher.id, child.id), true);
    const linked = await Booking.findById(booking.id).lean();
    assert.ok(linked.assignmentId);
    // Once only
    assert.equal(await assignStartedLessons(after), 0);
  });

  it("never assigns for a request that was not accepted", async () => {
    await request();
    const later = new Date(Date.now() + 9 * 24 * 60 * 60 * 1000);
    assert.equal(await assignStartedLessons(later), 0);
    assert.equal(await TeacherAssignment.isAssigned(teacher.id, child.id), false);
  });

  /** The Monday `weeks` weeks after the next one, as "YYYY-MM-DD" (the teacher's hours are UTC). */
  function monday(weeks) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + ((8 - date.getUTCDay()) % 7 || 7) + 7 * weeks);
    return date.toISOString().slice(0, 10);
  }

  it("starts on the date the parent picked, not before", async () => {
    const startsOn = monday(3);
    const res = await request({ startsOn });
    assert.equal(res.status, 201);
    assert.equal(res.json.booking.startsOn, startsOn);
    await answer(res.json.booking.id, "accept", { title: "Al-Fatiha", url: LINK });

    const [booking] = (await api(`/children/${child.id}/bookings`, { token: parent.token })).json
      .bookings;
    assert.equal(booking.nextLesson.date, startsOn);
    // The weeks before it have no lesson, so none can be cancelled
    const early = await api(
      `/children/${child.id}/bookings/${booking.id}/lessons/${monday(1)}/cancel`,
      { method: "PATCH", token: parent.token },
    );
    assert.equal(early.status, 404);
  });

  it("refuses a first date on another weekday, gone, or too far ahead", async () => {
    const tuesday = new Date(`${monday(1)}T00:00:00Z`);
    tuesday.setUTCDate(tuesday.getUTCDate() + 1);
    assert.equal((await request({ startsOn: tuesday.toISOString().slice(0, 10) })).status, 400);
    assert.equal((await request({ startsOn: monday(-3) })).status, 409);
    assert.equal((await request({ startsOn: monday(14) })).status, 409);
    assert.equal((await request({ startsOn: "next week" })).status, 400);
  });

  it("refuses a first date that falls on one of the teacher's group sessions", async () => {
    const startsOn = monday(2);
    await GroupSession.collection.insertOne({
      teacherId: new (await import("mongoose")).default.Types.ObjectId(teacher.id),
      title: "Group",
      subject: "quran",
      status: "active",
      startsAt: new Date(`${startsOn}T16:15:00Z`),
      endsAt: new Date(`${startsOn}T16:45:00Z`),
      minutes: 30,
      seats: 5,
      createdAt: new Date(),
    });
    assert.equal((await request({ startsOn })).status, 409);
    // Another week is free
    assert.equal((await request({ startsOn: monday(3) })).status, 201);
  });

  it("takes a time outside the teacher's hours as a request the teacher answers", async () => {
    // The teacher's hours are Monday 15:00 to 18:00: Tuesday 08:00 is outside them
    const res = await request({ weekday: 2, start: "08:00" });
    assert.equal(res.status, 201);
    assert.equal(res.json.booking.outsideHours, true);
    assert.equal(res.json.booking.approval, "pending");
    const inside = await request({ start: "15:00" });
    assert.equal(inside.json.booking.outsideHours, false);

    // Any time on 5 minutes, but not one inside an hour already taken
    assert.equal((await request({ weekday: 2, start: "08:32" })).status, 400);
    assert.equal((await request({ weekday: 2, start: "08:30" })).status, 409);
    assert.equal((await request({ weekday: 2, start: "07:05" })).status, 409);

    // Accepted, it does not hold the teacher's hours: they can still change them
    await answer(res.json.booking.id, "accept", { title: "Early lesson", url: LINK });
    const hours = await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: { windows: [{ weekday: 1, start: "15:00", end: "17:00" }] },
    });
    assert.equal(hours.status, 200);
  });
});
