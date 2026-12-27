// What a teacher is told in their inbox (FE-08): a new weekly lesson, a recitation to review and
// tomorrow's sessions. And "mark all as read", for everybody.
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
import ConsentRecord from "../../../src/features/accounts/models/ConsentRecord.js";
import GroupEnrollment from "../../../src/features/teaching/models/GroupEnrollment.js";
import GroupSession from "../../../src/features/teaching/models/GroupSession.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import QuranSession from "../../../src/features/quran/models/QuranSession.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherAvailability from "../../../src/features/teaching/models/TeacherAvailability.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import User from "../../../src/features/accounts/models/User.js";
import { makeSessionNotes } from "../../../src/features/teaching/services/sessionNotes.js";
import { tellTomorrowsLessons } from "../../../src/features/teaching/services/tomorrowNotices.js";

const LINK = "https://meet.google.com/abc-defg-hij";
const HOUR = 60 * 60 * 1000;
const id = () => new mongoose.Types.ObjectId();

describe("teacher notices (FE-08)", () => {
  let admin;
  let teacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await Promise.all([Notification.init(), TeacherAssignment.init(), TeacherNote.init()]);
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [
      Booking,
      GroupSession,
      GroupEnrollment,
      Notification,
      QuranSession,
      TeacherAssignment,
      TeacherAvailability,
      TeacherNote,
    ]) {
      await Model.deleteMany({});
    }
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    await assign(teacher, child);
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
  const assign = async (who, c) => {
    const res = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: c.id },
    });
    assert.equal(res.status, 201);
  };

  /** A weekly lesson on Wednesdays at 16:00, through the API. */
  async function book() {
    const res = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday: 3, start: "16:00" },
    });
    assert.equal(res.status, 201);
    return res.json.booking;
  }
  const told = (type, who = teacher) => Notification.find({ type, userId: who.id }).lean();

  // A Tuesday and the Wednesday after it, far from today
  const tuesday = (hour) => new Date(Date.UTC(2031, 0, 7, hour));

  describe("a new booking", () => {
    it("tells the teacher once, with the day and the time, as a request to accept", async () => {
      const booking = await book();
      const notices = await told("lesson_booked");
      assert.equal(notices.length, 1);
      assert.equal(String(notices[0].bookingId), booking.id);
      assert.equal(String(notices[0].childId), child.id);
      const { en, ar } = notices[0].title;
      assert.match(
        en,
        /new lesson request, Wednesday at 4:00\sPM\. Accept it in Reserved sessions\.$/,
      );
      assert.match(ar, /طلب درس جديد، الأربعاء الساعة 4:00/);
      assert.match(ar, /اقبله من الجلسات المحجوزة\.$/);
      // The design's line under the title: who booked, and the first lesson's day and time
      assert.match(
        notices[0].details.en,
        /'s parent asked for Wed \d{1,2} [A-Z][a-z]{2}, 4:00\sPM\.$/,
      );
      assert.match(notices[0].details.ar, /^طلب ولي أمر .* موعد الأربعاء \d{1,2} /);
      // The parent booked it: nothing to tell them
      assert.equal(await Notification.countDocuments({ userId: parent.userId }), 0);

      const { json } = await api("/notifications", { token: teacher.token });
      assert.equal(json.notifications[0].type, "lesson_booked");
      assert.equal(json.notifications[0].bookingId, booking.id);
      assert.deepEqual(json.notifications[0].details, notices[0].details);
    });

    it("a refused booking tells nobody", async () => {
      await book();
      const again = await api(`/children/${child.id}/bookings`, {
        method: "POST",
        token: parent.token,
        body: { teacherId: teacher.id, weekday: 3, start: "16:00" },
      });
      assert.equal(again.status, 409);
      assert.equal((await told("lesson_booked")).length, 1);
    });

    it("a notice that cannot be saved does not lose the booking", async (t) => {
      const log = t.mock.method(console, "error", () => {});
      t.mock.method(Notification, "create", () => Promise.reject(new Error("no database")));
      await book();
      assert.equal(await Booking.countDocuments(), 1);
      assert.equal(log.mock.callCount(), 1);
      assert.doesNotMatch(String(log.mock.calls[0].arguments[0]), new RegExp(child.name));
    });
  });

  describe("a recitation to review", () => {
    async function endedSession(decision, status = "completed") {
      const saved = await Child.findById(child.id).lean();
      await QuranSession.collection.insertOne({
        familyId: saved.familyId,
        childId: saved._id,
        surah: 112,
        status,
        currentAyah: 1,
        startedAt: new Date(),
        deadlineAt: new Date(),
        endedAt: new Date(),
        tries: decision ? [{ attemptId: id(), ayah: 1, decision, at: new Date() }] : [],
        notesMadeAt: null,
      });
      await makeSessionNotes({ percent: 0 });
    }

    it("tells the child's first teacher, and nobody else", async () => {
      const second = await makeStaff("teacher");
      const stranger = await makeStaff("teacher");
      await assign(second, child);
      await endedSession("uncertain");
      const [notice, ...others] = await told("recitation_to_review");
      assert.equal(others.length, 0);
      assert.equal(String(notice.childId), child.id);
      assert.match(notice.title.en, /has a new recitation to review\.$/);
      assert.match(notice.details.en, /sent Surah Al-Ikhlas, Ayah 1\. Our AI wasn't sure\.$/);
      assert.match(notice.details.ar, /سورة الإخلاص، الآية 1\./);
      for (const who of [second, stranger]) {
        assert.equal((await told("recitation_to_review", who)).length, 0);
      }
      assert.equal(await Notification.countDocuments({ userId: parent.userId }), 0);
    });

    it("keeps one unread notice for the child, and a new one after it is read", async () => {
      await endedSession("uncertain");
      await endedSession("uncertain");
      const [first, ...others] = await told("recitation_to_review");
      assert.equal(others.length, 0);
      await api(`/notifications/${first._id}/read`, { method: "PATCH", token: teacher.token });
      await endedSession("uncertain");
      assert.equal((await told("recitation_to_review")).length, 2);
    });

    it("says nothing when there is no recitation to review", async () => {
      await endedSession("accepted");
      await endedSession(null, "incomplete");
      assert.equal((await told("recitation_to_review")).length, 0);
    });

    it("says nothing to a suspended teacher or one who no longer has the child", async () => {
      await User.updateOne({ _id: teacher.id }, { $set: { status: "suspended" } });
      await endedSession("uncertain");
      await User.updateOne({ _id: teacher.id }, { $set: { status: "active" } });
      await TeacherAssignment.updateMany({}, { $set: { status: "revoked" } });
      await endedSession("uncertain");
      assert.equal((await told("recitation_to_review")).length, 0);
    });
  });

  describe("tomorrow's sessions", () => {
    it("tells the teacher once, from 24 hours before the lesson", async () => {
      const booking = await book();
      assert.equal(await tellTomorrowsLessons(tuesday(15)), 0);
      assert.equal(await tellTomorrowsLessons(tuesday(16)), 1);
      assert.equal(await tellTomorrowsLessons(tuesday(17)), 0);
      const [notice] = await told("lesson_tomorrow");
      assert.equal(String(notice.bookingId), booking.id);
      assert.match(notice.title.en, /^Tomorrow: your lesson with .*, Wednesday at 4:00\sPM\./);
      assert.match(notice.title.ar, /^غدًا: درسك مع /);
      assert.match(notice.details.en, / · Wed 8 Jan, 4:00\sPM\.$/);
      assert.match(notice.details.ar, / · الأربعاء 8 يناير، 4:00/);
      // The next week is another lesson
      assert.equal(await tellTomorrowsLessons(new Date(tuesday(16).getTime() + 168 * HOUR)), 1);
    });

    it("two servers at the same moment tell them once", async () => {
      await book();
      const sent = await Promise.all([
        tellTomorrowsLessons(tuesday(18)),
        tellTomorrowsLessons(tuesday(18)),
      ]);
      assert.equal(sent[0] + sent[1], 1);
    });

    it("says tomorrow only while it is tomorrow, and never asks for a link that is there", async () => {
      const booking = await book();
      const res = await api(`/teacher/bookings/${booking.id}/meeting-link`, {
        method: "PUT",
        token: teacher.token,
        body: { url: LINK },
      });
      assert.equal(res.status, 200);
      // Wednesday at 01:00: the lesson is today
      assert.equal(await tellTomorrowsLessons(tuesday(25)), 0);
      assert.equal(await tellTomorrowsLessons(tuesday(23)), 1);
      const [notice] = await told("lesson_tomorrow");
      assert.doesNotMatch(notice.title.en, /Meet/);
      assert.doesNotMatch(JSON.stringify(notice), /meet\.google/);
    });

    it("says nothing about a lesson that will not happen", async () => {
      const booking = await book();
      const none = async () => assert.equal(await tellTomorrowsLessons(tuesday(18)), 0);

      const skipped = [{ date: "2031-01-08", by: "teacher", at: new Date() }];
      await Booking.collection.updateOne({}, { $set: { skipped } });
      await none();
      await Booking.collection.updateOne({}, { $set: { skipped: [] } });

      await User.updateOne({ _id: teacher.id }, { $set: { status: "suspended" } });
      await none();
      await User.updateOne({ _id: teacher.id }, { $set: { status: "active" } });

      const realAssignment = (await Booking.findById(booking.id).lean()).assignmentId;
      await Booking.collection.updateOne({}, { $set: { assignmentId: id() } });
      await none();
      await Booking.collection.updateOne({}, { $set: { assignmentId: realAssignment } });

      await Booking.updateOne({ _id: booking.id }, { $set: { status: "cancelled" } });
      await none();
      await Booking.updateOne({ _id: booking.id }, { $set: { status: "active" } });

      // The check itself works: the same lesson is told when nothing is in the way
      assert.equal(await tellTomorrowsLessons(tuesday(18)), 1);
    });

    it("says nothing after the parent withdraws the consent", async (t) => {
      await book();
      t.mock.method(ConsentRecord, "hasActiveConsent", () => Promise.resolve(false));
      assert.equal(await tellTomorrowsLessons(tuesday(18)), 0);
    });

    it("tells about a group session only when a child is coming", async () => {
      const startsAt = new Date(Date.UTC(2031, 0, 8, 10));
      const group = await GroupSession.create({
        teacherId: teacher.id,
        title: "Short surahs",
        subject: "quran",
        startsAt,
        minutes: 45,
        endsAt: new Date(startsAt.getTime() + 45 * 60 * 1000),
        seats: 5,
      });
      assert.equal(await tellTomorrowsLessons(tuesday(12)), 0);
      await GroupEnrollment.collection.insertOne({ sessionId: group._id, status: "active" });
      assert.equal(await tellTomorrowsLessons(tuesday(12)), 1);
      assert.equal(await tellTomorrowsLessons(tuesday(13)), 0);
      const [notice] = await told("lesson_tomorrow");
      assert.equal(String(notice.groupSessionId), String(group._id));
      assert.match(notice.title.en, /"Short surahs", Wednesday at 10:00\sAM/);
    });
  });

  describe("mark all as read", () => {
    const notice = (userId, extra = {}) =>
      Notification.create({
        userId,
        type: "parent_message",
        title: { en: "New message", ar: "رسالة جديدة" },
        ...extra,
      });
    const readAll = (who, body) =>
      api("/notifications/read", { method: "PATCH", token: who.token, body });

    it("reads mine up to the newest one on my screen, and leaves a newer one unread", async () => {
      await notice(teacher.id);
      const onScreen = await notice(teacher.id);
      const newer = await notice(teacher.id);
      const theirs = await notice(parent.userId);

      const res = await readAll(teacher, { lastNotificationId: String(onScreen._id) });
      assert.equal(res.status, 200);
      assert.deepEqual([res.json.read, res.json.unread], [2, 1]);
      assert.equal((await Notification.findById(newer._id)).readAt, null);
      assert.equal((await Notification.findById(theirs._id)).readAt, null);

      const again = await readAll(teacher, { lastNotificationId: String(onScreen._id) });
      assert.deepEqual([again.json.read, again.json.unread], [0, 1]);
    });

    it("keeps the time a notification was first read", async () => {
      const readAt = new Date("2026-01-01T00:00:00Z");
      const old = await notice(teacher.id, { readAt });
      await readAll(teacher, { lastNotificationId: String(old._id) });
      assert.deepEqual((await Notification.findById(old._id)).readAt, readAt);
    });

    it("refuses anything that is not an id, and a person who is not signed in", async () => {
      for (const body of [
        {},
        { lastNotificationId: "x" },
        { lastNotificationId: { $gt: "" } },
        { lastNotificationId: String(id()), userId: String(id()) },
      ]) {
        assert.equal((await readAll(teacher, body)).status, 400);
      }
      assert.equal((await readAll({}, { lastNotificationId: String(id()) })).status, 401);
    });
  });
});
