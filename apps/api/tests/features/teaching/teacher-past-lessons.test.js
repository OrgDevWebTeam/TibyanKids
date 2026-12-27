// The teacher's past lessons (FE-08): worked out from their weekly bookings, only for children
// they may still see (security gate 2), with who joined each lesson's room.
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
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherAvailability from "../../../src/features/teaching/models/TeacherAvailability.js";
import LearnerProfile from "../../../src/features/progress/models/LearnerProfile.js";
import { addDays, dayOf, startOfDay } from "../../../src/shared/days.js";
import { weekdayOf } from "../../../src/features/tasks/services/planDay.js";

const oid = (id) => new mongoose.Types.ObjectId(id);
const MINUTE = 60 * 1000;

describe("the teacher's past lessons", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;
  let assignment;
  let booking;
  // The tests run in UTC (the default FAMILY_TIME_ZONE). The lesson is at 00:00 on yesterday's
  // weekday, so this week's lesson is always over, whatever time the tests run.
  let yesterday;

  before(async () => {
    await startTestApp();
    await Booking.init();
    await TeacherAssignment.init();
    await TeacherAvailability.init();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [Booking, TeacherAssignment, TeacherAvailability]) {
      await Model.deleteMany({});
    }
    // The model refuses deletes (the log is append-only), so the test clears the collection itself
    await AuditEvent.collection.deleteMany({});
    await LearnerProfile.collection.deleteMany({});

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
    assignment = assigned.json.assignment;

    yesterday = addDays(dayOf(new Date(), "UTC"), -1);
    const weekday = weekdayOf(yesterday);
    const hours = await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: { windows: [{ weekday, start: "00:00", end: "02:00" }] },
    });
    assert.equal(hours.status, 200);

    const booked = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday, start: "00:00" },
    });
    assert.equal(booked.status, 201);
    booking = booked.json.booking;
    // Booked two weeks before yesterday's lesson, at the start of that day: exactly 3 past lessons
    await Booking.collection.updateOne(
      { _id: oid(booking.id) },
      { $set: { createdAt: startOfDay(addDays(yesterday, -14), "UTC") } },
    );
  });

  const past = (query = "", token = teacher.token) =>
    api(`/teacher/lessons/past${query}`, { token });
  const joined = (role, at) =>
    AuditEvent.collection.insertOne({
      action: "lesson.joined",
      actorRole: role,
      targetType: "Booking",
      targetId: oid(booking.id),
      result: "success",
      createdAt: at,
    });

  it("lists the teacher's lessons that are over, newest first", async () => {
    const res = await past();
    assert.equal(res.status, 200);
    const { lessons } = res.json;
    assert.deepEqual(
      lessons.map((lesson) => lesson.date),
      [yesterday, addDays(yesterday, -7), addDays(yesterday, -14)],
    );
    const [last] = lessons;
    assert.equal(last.bookingId, booking.id);
    assert.equal(last.start, "00:00");
    assert.equal(last.end, booking.end);
    assert.equal(last.startsAt, `${yesterday}T00:00:00.000Z`);
    assert.equal("opensAt" in last, false);
    // Only the limited child view a teacher gets everywhere
    assert.deepEqual(Object.keys(last.child).sort(), [
      "ageBand",
      "arabicLevel",
      "id",
      "name",
      "nickname",
      "quranLevel",
    ]);
    assert.equal(last.child.id, child.id);
  });

  it("covers the last 28 days by default, or the range asked for", async () => {
    const today = dayOf(new Date(), "UTC");
    const all = await past();
    assert.equal(all.json.from, addDays(today, -28));
    assert.equal(all.json.to, today);

    const day = addDays(yesterday, -7);
    const one = await past(`?from=${day}&to=${day}`);
    assert.equal(one.status, 200);
    assert.deepEqual(
      one.json.lessons.map((lesson) => lesson.date),
      [day],
    );
  });

  it("counts the child's own login as the child's side", async () => {
    await joined("child", new Date(`${yesterday}T00:05:00Z`));
    const [last, before] = (await past()).json.lessons;
    assert.deepEqual(last.joined, { teacher: false, child: true });
    assert.deepEqual(before.joined, { teacher: false, child: false });
  });

  it("leaves out a lesson that was cancelled on its own", async () => {
    const date = addDays(yesterday, -7);
    const skip = { date, by: "teacher", at: new Date() };
    await Booking.collection.updateOne({ _id: oid(booking.id) }, { $set: { skipped: [skip] } });
    assert.deepEqual(
      (await past()).json.lessons.map((lesson) => lesson.date),
      [yesterday, addDays(yesterday, -14)],
    );
  });

  it("keeps the lessons of a cancelled booking that happened before the cancel", async () => {
    const cancel = await api(`/teacher/bookings/${booking.id}/cancel`, {
      method: "PATCH",
      token: teacher.token,
    });
    assert.equal(cancel.status, 200);
    // Cancelled between the second and the last lesson
    await Booking.collection.updateOne(
      { _id: oid(booking.id) },
      { $set: { cancelledAt: startOfDay(addDays(yesterday, -3), "UTC") } },
    );
    assert.deepEqual(
      (await past()).json.lessons.map((lesson) => lesson.date),
      [addDays(yesterday, -7), addDays(yesterday, -14)],
    );
  });

  it("shows another teacher of the same child none of these lessons", async () => {
    const assigned = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: otherTeacher.id, childId: child.id },
    });
    assert.equal(assigned.status, 201);
    const res = await past("", otherTeacher.token);
    assert.equal(res.status, 200);
    assert.deepEqual(res.json.lessons, []);
  });

  it("hides the lessons once the assignment ends (security gate 2)", async () => {
    const ended = await api(`/admin/teacher-assignments/${assignment.id}/end`, {
      method: "PATCH",
      token: admin.token,
    });
    assert.equal(ended.status, 200);
    assert.deepEqual((await past()).json.lessons, []);
  });

  it("refuses a bad range", async () => {
    const today = dayOf(new Date(), "UTC");
    for (const query of [
      "?from=2026-02-30",
      "?from=yesterday",
      "?page=2",
      `?from=${today}&to=${addDays(today, -1)}`,
      `?from=${addDays(today, -91)}&to=${today}`,
    ]) {
      assert.equal((await past(query)).status, 400, query);
    }
    assert.equal((await past(`?from=${addDays(today, -90)}&to=${today}`)).status, 200);
  });

  it("is for teachers only", async () => {
    assert.equal((await past("", parent.token)).status, 403);
    assert.equal((await api("/teacher/lessons/past")).status, 401);
  });

  it("says nobody joined when there is no join", async () => {
    for (const lesson of (await past()).json.lessons) {
      assert.deepEqual(lesson.joined, { teacher: false, child: false });
    }
  });

  it("says who joined each lesson's room while it was open", async () => {
    const lastStart = startOfDay(yesterday, "UTC").getTime();
    const weekBefore = lastStart - 7 * 24 * 60 * MINUTE;
    // The last lesson: the teacher 5 minutes early, the child through the parent's account
    await joined("teacher", new Date(lastStart - 5 * MINUTE));
    await joined("parent", new Date(lastStart + 3 * MINUTE));
    // The lesson before: only the teacher
    await joined("teacher", new Date(weekBefore + 10 * MINUTE));

    const [last, before, first] = (await past()).json.lessons;
    assert.deepEqual(last.joined, { teacher: true, child: true });
    assert.deepEqual(before.joined, { teacher: true, child: false });
    assert.deepEqual(first.joined, { teacher: false, child: false });
  });

  it("does not count a join outside the lesson's room time", async () => {
    const lastStart = startOfDay(yesterday, "UTC").getTime();
    // Before the room opens (it opens 15 minutes early), and after the lesson ended
    await joined("parent", new Date(lastStart - 16 * MINUTE));
    await joined("teacher", new Date(lastStart + 31 * MINUTE));
    const [last] = (await past()).json.lessons;
    assert.deepEqual(last.joined, { teacher: false, child: false });
  });

  describe("the child's biggest gap (Session details · Teacher sets title)", () => {
    const bookings = () => api("/teacher/bookings", { token: teacher.token });
    const mistake = (surah, ayah, count, lastAt) => ({
      surah,
      ayah,
      wordIndex: 0,
      code: "wrong",
      count,
      lastAt: new Date(lastAt),
    });

    it("is null before the child repeats a mistake", async () => {
      assert.equal((await bookings()).json.bookings[0].biggestGap, null);
    });

    it("names the mistake the child repeated most, the newest of a tie", async () => {
      await LearnerProfile.collection.insertOne({
        familyId: new mongoose.Types.ObjectId(),
        childId: oid(child.id),
        repeatedErrors: [
          mistake(112, 2, 3, "2026-11-01"),
          mistake(112, 3, 4, "2026-11-02"),
          mistake(112, 1, 4, "2026-11-05"),
        ],
      });
      const [{ biggestGap }] = (await bookings()).json.bookings;
      assert.deepEqual(biggestGap, {
        surah: 112,
        name: { en: "Al-Ikhlas", ar: "الإخلاص" },
        ayah: 1,
        count: 4,
      });
    });
  });
});
