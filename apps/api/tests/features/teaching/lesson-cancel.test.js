// One lesson of a weekly booking: cancelling it, the 15-minute rule, and its topic (FE-08,
// docs/contracts/lessons.md)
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
import { addDays, dayOf } from "../../../src/shared/days.js";
import { sendLessonReminders } from "../../../src/features/teaching/services/lessonReminders.js";
import { toClock } from "../../../src/features/teaching/services/weeklyTime.js";

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const EVERY_HOUR = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  start: "00:00",
  end: "24:00",
}));

describe("one lesson of a weekly booking", () => {
  let admin;
  let teacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await Booking.init();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    await Notification.deleteMany({});
    await AuditEvent.collection.deleteMany({});
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await createChild(parent.token);
    const made = [
      ["/consents", "POST", parent, { childId: child.id, status: "granted", policyVersion: "v1" }],
      ["/admin/teacher-assignments", "POST", admin, { teacherId: teacher.id, childId: child.id }],
      ["/teacher/availability", "PUT", teacher, { windows: EVERY_HOUR }],
    ];
    for (const [url, method, who, body] of made) {
      assert.ok((await api(url, { method, token: who.token, body })).status < 300, url);
    }
  });

  /** A weekly lesson whose next one starts at least this many hours from now (the tests are in UTC). */
  async function lessonIn(hours, more = {}) {
    const half = 30 * MINUTE;
    const startsAt = new Date(Math.ceil((Date.now() + hours * HOUR) / half) * half);
    const body = {
      teacherId: teacher.id,
      weekday: startsAt.getUTCDay(),
      start: toClock(startsAt.getUTCHours() * 60 + startsAt.getUTCMinutes()),
      ...more,
    };
    const res = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body,
    });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return { id: res.json.booking.id, date: dayOf(startsAt, "UTC"), startsAt };
  }
  const patch = (url, who) => api(url, { method: "PATCH", token: who?.token });
  const byParent = (id, date, who = parent, c = child) =>
    patch(`/children/${c.id}/bookings/${id}/lessons/${date}/cancel`, who);
  const byTeacher = (id, date, who = teacher) =>
    patch(`/teacher/bookings/${id}/lessons/${date}/cancel`, who);
  const weekly = (id, who = parent) => patch(`/children/${child.id}/bookings/${id}/cancel`, who);
  const listed = async () =>
    (await api(`/children/${child.id}/bookings`, { token: parent.token })).json.bookings;
  // Booking a lesson sends a notice of its own: only the cancelled ones are counted here
  const notices = (who) =>
    Notification.find({ userId: who.id ?? who.userId, type: "lesson_cancelled" }).lean();

  it("shows when the next lesson is", async () => {
    const { startsAt, date } = await lessonIn(30);
    const [booking] = await listed();
    assert.deepEqual(booking.nextLesson, {
      date,
      startsAt: startsAt.toISOString(),
      endsAt: new Date(startsAt.getTime() + 30 * MINUTE).toISOString(),
      topic: null,
    });
    assert.deepEqual(booking.cancelledDates, []);
  });

  it("the parent cancels one lesson, and the weekly lesson goes on", async () => {
    const { id, date, startsAt } = await lessonIn(30);
    const res = await byParent(id, date);
    assert.equal(res.status, 200, JSON.stringify(res.json));
    const { booking } = res.json;
    assert.equal(booking.status, "active");
    assert.deepEqual(booking.cancelledDates, [date]);
    assert.equal(booking.nextLesson.date, addDays(date, 7));
    assert.equal(booking.nextLesson.startsAt, new Date(startsAt.getTime() + 7 * DAY).toISOString());
    assert.equal((await listed()).length, 1);

    // The teacher is told which day, and sees it in their own list
    const [notice, ...more] = await notices(teacher);
    assert.equal(more.length, 0);
    assert.equal(notice.type, "lesson_cancelled");
    assert.equal(String(notice.bookingId), id);
    const day = String(Number(date.slice(8)));
    for (const text of [notice.title.en, notice.title.ar]) {
      assert.ok(text.includes(child.name) && text.includes(day), text);
    }
    const mine = await api("/teacher/bookings", { token: teacher.token });
    assert.deepEqual(mine.json.bookings[0].cancelledDates, [date]);
  });

  it("neither the parent nor the teacher can cancel in the last 15 minutes", async (t) => {
    const { id, date, startsAt } = await lessonIn(1);
    const endByTeacher = () => patch(`/teacher/bookings/${id}/cancel`, teacher);
    // The clock moves to `minutes` before the lesson
    const at = (minutes) => t.mock.timers.setTime(startsAt.getTime() - minutes * MINUTE);
    t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    at(14);
    const late = [byParent, byTeacher].map((cancel) => () => cancel(id, date));
    for (const ask of [...late, () => weekly(id), endByTeacher]) {
      const res = await ask();
      assert.equal(res.status, 409);
      assert.equal(res.json.error, "too_late");
      assert.equal(res.json.cancelBefore, new Date(startsAt.getTime() - 15 * MINUTE).toISOString());
    }
    assert.equal((await listed()).length, 1);
    assert.equal((await notices(teacher)).length, 0);
    // Once it has started too
    at(-1);
    assert.equal((await endByTeacher()).json.error, "too_late");

    at(15);
    assert.equal((await byTeacher(id, date)).status, 200);
    const [notice] = await notices(parent);
    assert.equal(notice.type, "lesson_cancelled");
    const events = await AuditEvent.find({ action: "booking.cancelled" }).lean();
    assert.equal(events.length, 1);
    assert.equal(events[0].meta.reason, `one lesson, ${date}`);
  });

  it("the parent keeps a notice of what they cancelled", async () => {
    const { id, date } = await lessonIn(48);
    assert.equal((await byParent(id, date)).status, 200);
    const [notice] = await notices(parent);
    assert.match(notice.title.en, /you cancelled the lesson on/);
    assert.equal((await weekly(id)).status, 200);
    assert.equal((await notices(parent)).length, 2);
  });

  it("says who gives each lesson and which subject", async () => {
    await lessonIn(30);
    const [booking] = await listed();
    assert.deepEqual(booking.teacher, { id: teacher.id, name: "teacher" });
    assert.equal(booking.subject, null);
    await api("/teacher/profile", {
      method: "PUT",
      token: teacher.token,
      body: { name: "teacher", subjects: ["arabic"] },
    });
    await lessonIn(60);
    assert.ok((await listed()).some((item) => item.subject === "arabic"));
    const res = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday: 1, start: "03:00", subject: "quran" },
    });
    assert.equal(res.status, 409);
  });

  it("the parent can cancel the weekly lesson an hour before, and the teacher is told", async () => {
    const { id } = await lessonIn(1);
    assert.equal((await weekly(id)).status, 200);
    const [notice] = await notices(teacher);
    assert.equal(notice.type, "lesson_cancelled");
    assert.equal((await listed()).length, 0);
  });

  it("a lesson already cancelled does not close the weekly one", async () => {
    const { id, date } = await lessonIn(5);
    assert.equal((await byTeacher(id, date)).status, 200);
    // The next lesson is now more than a week away
    assert.equal((await byParent(id, addDays(date, 7))).status, 200);
    assert.equal((await weekly(id)).status, 200);
  });

  it("cancels a date once, also when both do it at the same moment", async () => {
    const { id, date } = await lessonIn(30);
    const answers = await Promise.all([byParent(id, date), byTeacher(id, date)]);
    assert.deepEqual(answers.map((res) => res.status).sort(), [200, 409]);
    assert.equal((await byParent(id, date)).status, 409);
    const saved = await Booking.findById(id).lean();
    assert.equal(saved.skipped.length, 1);
    // One cancel: each side is told once at most
    const told = await Notification.find({ type: "lesson_cancelled" }).lean();
    assert.equal(new Set(told.map((item) => String(item.userId))).size, told.length);
  });

  it("refuses a date with no lesson, in the past, too far away, or not a date", async () => {
    const { id, date } = await lessonIn(30);
    assert.equal((await byParent(id, addDays(date, 1))).status, 400);
    assert.equal((await byParent(id, addDays(date, -7))).status, 409);
    assert.equal((await byParent(id, addDays(date, 70))).status, 400);
    assert.equal((await byParent(id, addDays(date, 49))).status, 200);
    for (const bad of ["tomorrow", "2026-02-30", "2026-1-1"]) {
      assert.equal((await byParent(id, bad)).status, 400, bad);
      assert.equal((await byTeacher(id, bad)).status, 400, bad);
    }
  });

  it("only for the lesson's own family and teacher", async () => {
    const { id, date } = await lessonIn(30);
    const stranger = await registerParent();
    const theirs = await createChild(stranger.token);
    assert.equal((await byParent(id, date, undefined)).status, 200); // the default parent
    const next = addDays(date, 7);
    assert.equal((await byParent(id, next, stranger)).status, 404);
    assert.equal((await byParent(id, next, stranger, theirs)).status, 404);
    assert.equal((await byTeacher(id, next, await makeStaff("teacher"))).status, 404);
    assert.equal((await byTeacher(id, next, parent)).status, 403);
    assert.equal((await byTeacher(id, next, {})).status, 401);
    assert.equal((await byParent(String(new mongoose.Types.ObjectId()), next)).status, 404);
    assert.equal((await byParent("not-an-id", next)).status, 404);
  });

  it("stays closed to the child's own login", async () => {
    const { id, date } = await lessonIn(30);
    const made = await api(`/children/${child.id}/child-login`, {
      method: "POST",
      token: parent.token,
    });
    const login = await api("/auth/child-login", {
      method: "POST",
      body: { code: made.json.code },
    });
    assert.equal((await byParent(id, date, login.json)).status, 403);
  });

  it("sends no reminder and gives no link for a cancelled lesson", async () => {
    const { id, date, startsAt } = await lessonIn(1);
    const link = { url: "https://meet.google.com/abc-defg-hij" };
    await api(`/teacher/bookings/${id}/meeting-link`, {
      method: "PUT",
      token: teacher.token,
      body: link,
    });
    assert.equal((await byTeacher(id, date)).status, 200);
    assert.equal(await sendLessonReminders(new Date(startsAt.getTime() - 5 * MINUTE)), 0);

    const room = await api(`/children/${child.id}/bookings/${id}/room`, {
      method: "POST",
      token: parent.token,
    });
    assert.equal(room.json.error, "room_closed");
    // It opens for the lesson after it
    assert.equal(
      room.json.opensAt,
      new Date(startsAt.getTime() + 7 * DAY - 15 * MINUTE).toISOString(),
    );
  });

  it("frees the time of that date for a group session", async () => {
    const { id, date, startsAt } = await lessonIn(30);
    const plan = () =>
      api("/teacher/group-sessions", {
        method: "POST",
        token: teacher.token,
        body: {
          title: "Together",
          meetingUrl: "https://meet.google.com/tog-ethe-rrr",
          subject: "quran",
          startsAt: startsAt.toISOString(),
          minutes: 30,
          seats: 3,
        },
      });
    assert.equal((await plan()).status, 409);
    assert.equal((await byTeacher(id, date)).status, 200);
    assert.equal((await plan()).status, 201);
  });

  describe("the topic", () => {
    const write = (id, date, topic, who = teacher) =>
      api(`/teacher/bookings/${id}/lessons/${date}/topic`, {
        method: "PUT",
        token: who.token,
        body: { topic },
      });

    it("can be written by the parent when booking, for every lesson", async () => {
      const { id, date } = await lessonIn(30, { topic: "  Short vowels  " });
      const mine = await api("/teacher/bookings", { token: teacher.token });
      for (const [booking] of [await listed(), mine.json.bookings]) {
        assert.equal(booking.topic, "Short vowels");
        assert.equal(booking.nextLesson.topic, "Short vowels");
      }

      // The teacher's topic is for its own date only, and what the parent asked for stays
      const res = await write(id, date, "Surah Al-Ikhlas");
      assert.equal(res.json.booking.nextLesson.topic, "Surah Al-Ikhlas");
      assert.equal(res.json.booking.topic, "Short vowels");
      await byTeacher(id, date);
      assert.equal((await listed())[0].nextLesson.topic, "Short vowels");
    });

    it("goes back to the parent's when the teacher removes theirs", async () => {
      const { id, date } = await lessonIn(30, { topic: "Short vowels" });
      await write(id, date, "Surah Al-Ikhlas");
      const res = await write(id, date, null);
      assert.deepEqual(res.json.lesson, { date, topic: "Short vowels" });
      assert.equal(res.json.booking.nextLesson.topic, "Short vowels");
    });

    it("is left to the teacher when the parent sends null or nothing", async () => {
      for (const more of [{}, { topic: null }]) {
        const { id } = await lessonIn(30, more);
        const [booking] = await listed();
        assert.equal(booking.topic, null);
        assert.equal(booking.nextLesson.topic, null);
        assert.equal((await weekly(id)).status, 200);
      }
    });

    it("refuses a bad topic when booking, and books nothing", async () => {
      for (const topic of ["", "   ", "x".repeat(101), 5, { $ne: "" }, ["a"]]) {
        const res = await api(`/children/${child.id}/bookings`, {
          method: "POST",
          token: parent.token,
          body: { teacherId: teacher.id, weekday: 1, start: "10:00", topic },
        });
        assert.equal(res.status, 400, JSON.stringify(topic));
      }
      assert.deepEqual(await listed(), []);
      await lessonIn(30, { topic: "x".repeat(100) });
      assert.equal((await listed()).length, 1);
    });

    it("is written by the teacher for one date and read by the family", async () => {
      const { id, date } = await lessonIn(30);
      const res = await write(id, date, "  Surah Al-Ikhlas  ");
      assert.equal(res.status, 200, JSON.stringify(res.json));
      assert.deepEqual(res.json.lesson, { date, topic: "Surah Al-Ikhlas" });

      const [seen] = await listed();
      assert.equal(seen.nextLesson.topic, "Surah Al-Ikhlas");
      assert.deepEqual(seen.topics, [{ date, topic: "Surah Al-Ikhlas" }]);

      // The week after has its own, and cancelling this one moves on to it
      const later = addDays(date, 7);
      await write(id, later, "Surah Al-Falaq");
      assert.equal((await listed())[0].nextLesson.topic, "Surah Al-Ikhlas");
      await byTeacher(id, date);
      assert.deepEqual((await listed())[0].nextLesson.topic, "Surah Al-Falaq");
      assert.equal((await write(id, date, "Too late")).status, 409);
    });

    it("is replaced, also when saved twice at the same moment, and removed with null", async () => {
      const { id, date } = await lessonIn(30);
      const answers = await Promise.all([write(id, date, "One"), write(id, date, "Two")]);
      assert.deepEqual(
        answers.map((res) => res.status),
        [200, 200],
      );
      assert.equal((await Booking.findById(id).lean()).topics.length, 1);
      assert.equal((await write(id, date, "Three")).json.booking.nextLesson.topic, "Three");
      assert.equal((await write(id, date, null)).json.booking.nextLesson.topic, null);
      assert.deepEqual((await Booking.findById(id).lean()).topics, []);
    });

    it("can be written after the lesson, and shows in the past lessons", async () => {
      const { id, date } = await lessonIn(30);
      const last = addDays(date, -7);
      // Not booked yet on that day
      assert.equal((await write(id, last, "Before")).status, 400);

      const _id = new mongoose.Types.ObjectId(id);
      const createdAt = new Date(Date.now() - 60 * DAY);
      await Booking.collection.updateOne({ _id }, { $set: { createdAt } });
      assert.equal((await write(id, last, "Letters")).status, 200);
      const past = await api("/teacher/lessons/past", { token: teacher.token });
      assert.deepEqual(
        past.json.lessons.slice(0, 2).map((lesson) => [lesson.date, lesson.topic]),
        [
          [last, "Letters"],
          [addDays(last, -7), null],
        ],
      );
      // Past dates are not in the family's coming topics
      assert.deepEqual((await listed())[0].topics, []);
      assert.equal((await write(id, addDays(date, -35), "Too old")).status, 400);
    });

    it("refuses a bad topic or date", async () => {
      const { id, date } = await lessonIn(30);
      for (const bad of ["", "   ", "x".repeat(101), 5, { $ne: "" }, undefined]) {
        assert.equal((await write(id, date, bad)).status, 400, String(bad));
      }
      assert.equal((await write(id, date, "x".repeat(100))).status, 200);
      assert.equal((await write(id, addDays(date, 1), "Topic")).status, 400);
      assert.equal((await write(id, addDays(date, 70), "Topic")).status, 400);
      assert.equal((await write(id, "soon", "Topic")).status, 400);
    });

    it("only by the lesson's own teacher", async () => {
      const { id, date } = await lessonIn(30);
      assert.equal((await write(id, date, "T", await makeStaff("teacher"))).status, 404);
      assert.equal((await write(id, date, "T", parent)).status, 403);
      assert.equal((await write(id, date, "T", {})).status, 401);
      assert.equal((await write("not-an-id", date, "T")).status, 404);

      // Security gate 2: not while the parent's consent is withdrawn
      const body = { childId: child.id, status: "withdrawn", policyVersion: "v1" };
      await api("/consents", { method: "POST", token: parent.token, body });
      assert.equal((await write(id, date, "T")).status, 404);
    });
  });
});
