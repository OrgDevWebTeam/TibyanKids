// The teacher's home (Figma "tibyan v2", Teacher dashboard, 13 · Dashboard): GET /teacher/dashboard
// gives the lessons of the next 7 days, the recitations waiting, the newest parent replies and the
// tile numbers, only about children the teacher is assigned to now (security gate 2).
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
import Booking from "../../../src/features/teaching/models/Booking.js";
import Child from "../../../src/features/children/models/Child.js";
import GroupSession from "../../../src/features/teaching/models/GroupSession.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherAvailability from "../../../src/features/teaching/models/TeacherAvailability.js";
import TeacherMessage from "../../../src/features/teaching/models/TeacherMessage.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import { addDays, dayOf } from "../../../src/shared/days.js";
import { weekdayOf } from "../../../src/features/tasks/services/planDay.js";
import { toClock } from "../../../src/features/teaching/services/weeklyTime.js";

const oid = (value) => new mongoose.Types.ObjectId(value === undefined ? undefined : String(value));
const MINUTE = 60 * 1000;

/** "HH:MM" in UTC, the time zone the tests run in. */
const hhmm = (date) => date.toISOString().slice(11, 16);
// The API's end of a lesson that starts the day before midnight is past 24:00 ("23:36" → "24:06"),
// on the start's day; the web shows it as 12:06 AM
const endOf = (date, minutes) => toClock(date.getUTCHours() * 60 + date.getUTCMinutes() + minutes);

describe("GET /teacher/dashboard", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;
  // The tests run in UTC (the default FAMILY_TIME_ZONE)
  let today;

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [
      Booking,
      GroupSession,
      TeacherAssignment,
      TeacherAvailability,
      TeacherMessage,
      TeacherNote,
    ]) {
      await Model.deleteMany({});
    }
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    await assign(teacher, child);
    today = dayOf(new Date(), "UTC");
  });

  async function activeChild(owner) {
    const made = await createChild(owner.token);
    const res = await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(res.status, 201);
    return made;
  }
  async function assign(who, c) {
    const res = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: c.id },
    });
    assert.equal(res.status, 201);
  }

  const dashboard = (who = teacher) => api("/teacher/dashboard", { token: who.token });

  /** Fields every record about a child carries. */
  async function about(c) {
    const { _id, familyId } = await Child.findById(c.id).lean();
    return { childId: _id, familyId };
  }

  /** A weekly lesson on the weekday of `date`, written directly. */
  async function weekly(date, { start = 0, minutes = 30, who = teacher, c = child, ...more } = {}) {
    const assignment = await TeacherAssignment.findOne({
      teacherId: oid(who.id),
      childId: oid(c.id),
    }).lean();
    await Booking.collection.insertOne({
      ...(await about(c)),
      teacherId: oid(who.id),
      assignmentId: assignment?._id ?? oid(),
      weekday: weekdayOf(date),
      start,
      minutes,
      timeZone: "UTC",
      status: "active",
      skipped: [],
      topics: [],
      createdAt: new Date(Date.now() - 30 * 24 * 60 * MINUTE),
      ...more,
    });
  }

  async function note(createdAt, more = {}, c = child) {
    await TeacherNote.collection.insertOne({
      ...(await about(c)),
      sessionId: oid(),
      source: "uncertain_ayah",
      surah: 112,
      ayah: 1,
      attemptId: oid(),
      status: "open",
      createdAt,
      ...more,
    });
  }

  async function message(from, more = {}, c = child, who = teacher) {
    await TeacherMessage.collection.insertOne({
      ...(await about(c)),
      teacherId: oid(who.id),
      from,
      text: "Thank you!",
      readAt: null,
      createdAt: new Date(),
      ...more,
    });
  }

  it("is empty for a teacher with nothing yet, apart from the assigned child", async () => {
    const res = await dashboard();
    assert.equal(res.status, 200);
    assert.equal(res.json.timeZone, "UTC");
    assert.equal(res.json.today, today);
    assert.deepEqual(res.json.counts, {
      sessionsToday: 0,
      sessionsThisWeek: 0,
      recitations: 0,
      newReplies: 0,
      openMinutes: 0,
      students: 1,
    });
    assert.deepEqual([res.json.sessions, res.json.recitations, res.json.replies], [[], [], []]);
  });

  it("lists the lessons of the next 7 days that have not ended, soonest first", async () => {
    const tomorrow = addDays(today, 1);
    const yesterday = addDays(today, -1);
    // Tomorrow at 00:00, with a topic for that date
    await weekly(tomorrow, { topics: [{ date: tomorrow, topic: "Surah Al-Fil" }] });
    // Yesterday's weekday comes again on the 7th day
    await weekly(yesterday, { start: 60 });
    // Today at 00:00 for 1 minute: already over, and next week's is past the 7 days
    if (Date.now() - Date.parse(`${today}T00:00:00Z`) > 2 * MINUTE)
      await weekly(today, { minutes: 1 });
    // A group session that starts in an hour, on a whole minute (the API rounds to the minute), and
    // a minute later if that is midnight, so that it never ties with tomorrow's 00:00 lesson
    let startsAt = new Date(Math.ceil((Date.now() + 60 * MINUTE) / MINUTE) * MINUTE);
    if (hhmm(startsAt) === "00:00") startsAt = new Date(startsAt.getTime() + MINUTE);
    await GroupSession.collection.insertOne({
      teacherId: oid(teacher.id),
      title: "Tajweed circle",
      description: "",
      subject: "quran",
      ageBand: null,
      startsAt,
      minutes: 30,
      endsAt: new Date(startsAt.getTime() + 30 * MINUTE),
      seats: 4,
      status: "active",
      meetingUrl: null,
    });

    const { sessions, counts } = (await dashboard()).json;
    assert.deepEqual(
      sessions.map(({ kind, date, start, end }) => [kind, date, start, end]),
      [
        // After 23:00 the group starts tomorrow, after the 00:00 lesson: its times come from
        // startsAt, never from where it is in the list
        ["group", dayOf(startsAt, "UTC"), hhmm(startsAt), endOf(startsAt, 30)],
        ["one_to_one", tomorrow, "00:00", "00:30"],
        ["one_to_one", addDays(today, 6), "01:00", "01:30"],
      ].sort((a, b) => (a[1] + a[2]).localeCompare(b[1] + b[2])),
    );
    const lesson = sessions.find((s) => s.date === tomorrow);
    assert.equal(lesson.topic, "Surah Al-Fil");
    // Only the limited child view a teacher gets everywhere
    for (const field of ["dateOfBirth", "familyId", "parentId", "photo", "avatar"]) {
      assert.equal(field in lesson.child, false, field);
    }
    assert.equal(lesson.child.id, child.id);
    const group = sessions.find((s) => s.kind === "group");
    assert.equal(group.topic, "Tajweed circle");
    assert.equal(group.child, null);

    assert.equal(counts.sessionsThisWeek, 3);
    assert.equal(counts.sessionsToday, sessions.filter((s) => s.date === today).length);
  });

  it("leaves out a cancelled date, a cancelled lesson and other teachers' lessons", async () => {
    const tomorrow = addDays(today, 1);
    await weekly(tomorrow, { skipped: [{ date: tomorrow, by: "parent", at: new Date() }] });
    await weekly(addDays(today, 2), { status: "cancelled", cancelledAt: new Date() });
    await assign(otherTeacher, child);
    await weekly(addDays(today, 3), { who: otherTeacher });

    const { sessions, counts } = (await dashboard()).json;
    assert.deepEqual(sessions, []);
    assert.equal(counts.sessionsThisWeek, 0);
  });

  it("never shows a child the teacher is no longer assigned to", async () => {
    const other = await activeChild(parent);
    await weekly(addDays(today, 1), { c: other });
    await note(new Date(), {}, other);
    await message("parent", {}, other);

    const { sessions, recitations, replies, counts } = (await dashboard()).json;
    assert.deepEqual([sessions, recitations, replies], [[], [], []]);
    assert.equal(counts.students, 1);
    assert.equal(counts.recitations, 0);
    assert.equal(counts.newReplies, 0);
  });

  it("counts the weekly hours that no lesson takes", async () => {
    await TeacherAvailability.collection.insertOne({
      teacherId: oid(teacher.id),
      timeZone: "UTC",
      windows: [
        { weekday: 1, start: 9 * 60, end: 11 * 60 },
        { weekday: 3, start: 16 * 60, end: 17 * 60 },
      ],
    });
    // Monday 09:00 for 30 minutes
    let monday = today;
    while (weekdayOf(monday) !== 1) monday = addDays(monday, 1);
    await weekly(monday, { start: 9 * 60 });

    assert.equal((await dashboard()).json.counts.openMinutes, 3 * 60 - 30);
  });

  it("shows the 3 oldest recitations waiting, and counts them all", async () => {
    const at = (hour) => new Date(Date.UTC(2026, 11, 1, hour));
    await note(at(9), { ayah: 4, source: "retry_limit" });
    await note(at(8), { ayah: 3 });
    await note(at(10), { ayah: 5 });
    await note(at(11), { ayah: 6 });
    // Not on the Waiting list: nothing to listen to, or already reviewed
    await note(at(7), { source: "unclear_audio", attemptId: null });
    await note(at(6), { status: "closed", decision: "correct" });

    const { recitations, counts } = (await dashboard()).json;
    assert.equal(counts.recitations, 4);
    assert.deepEqual(
      recitations.map(({ ayah, source }) => [ayah, source]),
      [
        [3, "uncertain_ayah"],
        [4, "retry_limit"],
        [5, "uncertain_ayah"],
      ],
    );
    assert.deepEqual(Object.keys(recitations[0]).sort(), [
      "ayah",
      "child",
      "createdAt",
      "id",
      "reading",
      "source",
      "surah",
    ]);
    assert.equal(recitations[0].child.id, child.id);
  });

  it("shows the 2 newest parent replies and counts the unread ones", async () => {
    const second = await activeChild(parent);
    const third = await activeChild(parent);
    await assign(teacher, second);
    await assign(teacher, third);
    await message("parent", { text: "first" });
    await message("parent", { text: "read", readAt: new Date() }, second);
    await message("parent", { text: "newest" }, third);
    // The teacher's own message is not a reply
    await message("teacher", { text: "mine" }, third);

    const { replies, counts } = (await dashboard()).json;
    assert.equal(counts.newReplies, 2);
    assert.deepEqual(
      replies.map((reply) => [reply.child.id, reply.message.text, reply.unread]),
      [
        [third.id, "newest", 1],
        [second.id, "read", 0],
      ],
    );
  });

  it("is for teachers only", async () => {
    assert.equal((await api("/teacher/dashboard", { token: parent.token })).status, 403);
    assert.equal((await api("/teacher/dashboard", {})).status, 401);
  });
});
