// The Google Meet link of a weekly lesson (BE-09): only that booking's two sides get it, around its
// time, and both are reminded 15 minutes before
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
import Notification from "../../../src/features/accounts/models/Notification.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherAvailability from "../../../src/features/teaching/models/TeacherAvailability.js";
import User from "../../../src/features/accounts/models/User.js";
import { sendLessonReminders } from "../../../src/features/teaching/services/lessonReminders.js";
// Loaded after the test helper, because the mailer reads the settings the helper sets.
const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");

const LINK = "https://meet.google.com/abc-defg-hij";
const MINUTE = 60 * 1000;
const clock = (minute) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;

/** A weekly slot (UTC, the default family time zone) whose room is open right now. */
function openSlot() {
  const now = new Date();
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  let start = Math.floor(minute / 30) * 30;
  let weekday = now.getUTCDay();
  // Too close to its end: take the next lesson, which opens 15 minutes early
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
  async function lesson(slot = openSlot(), { link = LINK } = {}) {
    const [c, owner] = [child, parent];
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
    if (link) assert.equal((await saveLink(booked.json.booking.id, link)).status, 200);
    const assignment = await TeacherAssignment.findOne({ childId: c.id, status: "active" });
    return { booking: booked.json.booking, assignmentId: String(assignment._id) };
  }

  const saveLink = (bookingId, url, who = teacher) =>
    api(`/teacher/bookings/${bookingId}/meeting-link`, {
      method: "PUT",
      token: who.token,
      body: { url },
    });
  const parentRoom = (bookingId, owner = parent, c = child) =>
    api(`/children/${c.id}/bookings/${bookingId}/room`, { method: "POST", token: owner.token });
  const teacherRoom = (bookingId, who = teacher) =>
    api(`/teacher/bookings/${bookingId}/room`, { method: "POST", token: who.token });

  it("gives the parent and the teacher the link around the lesson, and writes both down", async () => {
    const { booking } = await lesson();
    for (const res of [await parentRoom(booking.id), await teacherRoom(booking.id)]) {
      assert.equal(res.status, 200);
      const { room } = res.json;
      assert.equal(room.provider, "google_meet");
      assert.equal(room.url, LINK);
      assert.equal(new Date(room.startsAt) - new Date(room.opensAt), 15 * MINUTE);
      assert.equal(new Date(room.closesAt) - new Date(room.startsAt), 30 * MINUTE);
      assert.ok(new Date(room.closesAt) > new Date());
    }
    // The teacher's past lessons read these fields to say who joined
    const joins = await AuditEvent.find({ action: "lesson.joined" }).lean();
    assert.deepEqual(joins.map((join) => join.actorRole).sort(), ["parent", "teacher"]);
    for (const join of joins) {
      assert.equal(join.targetType, "Booking");
      assert.equal(String(join.targetId), booking.id);
      assert.ok(!JSON.stringify(join).includes("meet.google"));
    }
  });

  it("shows families only whether there is a link, outside the room route", async () => {
    const { booking } = await lesson(openSlot(), { link: null });
    const list = async (who, path) => (await api(path, { token: who.token })).json.bookings[0];
    const ofChild = `/children/${child.id}/bookings`;
    assert.equal((await list(parent, ofChild)).hasMeetingLink, false);

    await saveLink(booking.id, LINK);
    const seen = await list(parent, ofChild);
    assert.equal(seen.hasMeetingLink, true);
    assert.ok(!JSON.stringify(seen).includes("meet.google"));
    assert.equal((await list(teacher, "/teacher/bookings")).meetingUrl, LINK);
  });

  it("says when the teacher has not added the link, and the teacher can remove it", async () => {
    const { booking } = await lesson(openSlot(), { link: null });
    const none = await parentRoom(booking.id);
    assert.deepEqual([none.status, none.json.error], [409, "no_link"]);
    assert.equal(await AuditEvent.countDocuments({ action: "lesson.joined" }), 0);

    await saveLink(booking.id, LINK);
    assert.equal((await parentRoom(booking.id)).status, 200);
    assert.equal((await saveLink(booking.id, null)).status, 200);
    assert.equal((await parentRoom(booking.id)).json.error, "no_link");
  });

  it("takes only a Google Meet room as the link", async () => {
    const { booking } = await lesson(openSlot(), { link: null });
    for (const url of [
      "",
      "meet.google.com/abc-defg-hij",
      "http://meet.google.com/abc-defg-hij",
      "https://meet.google.com.evil.dev/abc-defg-hij",
      "https://evil.dev/https://meet.google.com/abc-defg-hij",
      "https://meet.google.com/abc-defg-hij?authuser=1",
      "https://meet.google.com/abc-defg-hij\nhttps://evil.dev",
      "javascript:alert(1)",
      { $ne: "" },
      undefined,
    ]) {
      assert.equal((await saveLink(booking.id, url)).status, 400, String(url));
    }
  });

  it("keeps one link for one lesson, and lets only its teacher save it", async () => {
    const slot = openSlot();
    const { booking } = await lesson(slot);
    const second = await lesson(
      { weekday: (slot.weekday + 2) % 7, start: "10:00" },
      { link: null },
    );
    assert.equal((await saveLink(second.booking.id, LINK)).status, 409);
    assert.equal((await saveLink(booking.id, LINK)).status, 200);

    assert.equal((await saveLink(booking.id, LINK, otherTeacher)).status, 404);
    assert.equal((await saveLink(booking.id, LINK, parent)).status, 403);
    assert.equal((await saveLink("not-an-id", LINK)).status, 404);
    await Booking.updateOne({ _id: booking.id }, { status: "cancelled" });
    assert.equal((await saveLink(booking.id, LINK)).status, 404);
    // The cancelled lesson no longer holds the link
    assert.equal((await saveLink(second.booking.id, LINK)).status, 200);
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
    // Cancelled in time: nobody can cancel a lesson that is on now (lesson-cancel.test.js)
    await Booking.updateOne(
      { _id: first.booking.id },
      { status: "cancelled", cancelledAt: new Date(), cancelReason: "teacher" },
    );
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

  describe("the reminder", () => {
    beforeEach(() => Notification.deleteMany({}));

    // Wednesday 2 December 2026, 10:00 UTC
    const slot = { weekday: 3, start: "10:00" };
    const at = (time) => new Date(`2026-12-02T${time}Z`);
    const reminders = () => Notification.find({ type: "lesson_starting" }).lean();

    it("goes once to the parent and once to the teacher, 15 minutes before", async () => {
      const { booking } = await lesson(slot);
      assert.equal(await sendLessonReminders(at("09:44:59")), 0);
      assert.equal(await sendLessonReminders(at("09:45:00")), 2);
      assert.equal(await sendLessonReminders(at("09:46:00")), 0);

      const sent = await reminders();
      assert.deepEqual(
        sent.map((notice) => String(notice.userId)).sort(),
        [parent.userId, teacher.id].sort(),
      );
      for (const notice of sent) {
        assert.equal(String(notice.bookingId), booking.id);
        assert.ok(!JSON.stringify(notice).includes("meet.google"));
      }
      // The next week's lesson has its own reminder
      assert.equal(await sendLessonReminders(new Date("2026-12-09T09:50:00Z")), 2);
    });

    it("gives the teacher the lesson's topic under the title, and nothing without one", async () => {
      await lesson({ ...slot, topic: "Revise Surah Al-Fil with tajweed" });
      await sendLessonReminders(at("09:50:00"));
      const sent = await reminders();
      const mine = sent.find((notice) => String(notice.userId) === teacher.id);
      assert.deepEqual(mine.details, {
        en: "Revise Surah Al-Fil with tajweed",
        ar: "Revise Surah Al-Fil with tajweed",
      });
      const theirs = sent.find((notice) => String(notice.userId) === parent.userId);
      assert.equal(theirs.details?.en, undefined);

      await Notification.deleteMany({});
      await sendLessonReminders(new Date("2026-12-09T09:50:00Z"));
      const next = (await reminders()).find((notice) => String(notice.userId) === teacher.id);
      assert.equal(next.details?.en, "Revise Surah Al-Fil with tajweed");
    });

    it("sends each one once when two servers run at the same moment", async () => {
      await lesson(slot);
      await Promise.all([sendLessonReminders(at("09:50:00")), sendLessonReminders(at("09:50:00"))]);
      assert.equal((await reminders()).length, 2);
    });

    it("is still sent late, but never after the start", async () => {
      await lesson(slot);
      assert.equal(await sendLessonReminders(at("10:00:00")), 0);
      assert.equal(await sendLessonReminders(at("09:59:00")), 2);
    });

    describe("by email, to the parent", () => {
      // Only these emails: the one after the booking goes out on its own time
      const emails = () =>
        outbox.filter(({ email }) => /^Your child's session starts soon/.test(email?.subject));
      beforeEach(() => {
        outbox.length = 0;
      });

      it("goes once, with the link and the details, and without the child's name", async () => {
        await lesson({ ...slot, topic: "Surah Al-Fil" });
        for (const time of ["09:44:59", "09:45:00", "09:46:00", "09:59:00"]) {
          await sendLessonReminders(at(time));
        }
        assert.equal(emails().length, 1);
        const [{ to, email }] = emails();
        assert.equal(to, (await User.findById(parent.userId)).email);
        assert.equal(email.html.split(`href="${LINK}"`).length - 1, 1, "once");
        for (const text of [LINK, "Wednesday, December 2, 2026", "10:00 AM", "Surah Al-Fil"]) {
          assert.ok(email.text.includes(text), text);
        }
        assert.ok(!`${email.subject}${email.text}${email.html}`.includes(child.name));
      });

      it("waits for a link the teacher adds late", async () => {
        const { booking } = await lesson(slot, { link: null });
        await sendLessonReminders(at("09:45:00"));
        await sendLessonReminders(at("09:54:00"));
        assert.equal(emails().length, 0);

        await saveLink(booking.id, LINK);
        await sendLessonReminders(at("09:54:30"));
        assert.equal(emails().length, 1);
        const [, rest] = emails()[0].email.text.split("Join the session: ");
        assert.equal(rest?.split("\n")[0], LINK);
      });

      it("goes without a link 5 minutes before, and not again when the link comes", async () => {
        const { booking } = await lesson(slot, { link: null });
        await sendLessonReminders(at("09:55:00"));
        assert.equal(emails().length, 1);
        const { email } = emails()[0];
        assert.ok(!email.html.includes("meet.google"));
        assert.match(email.text, /The teacher has not added the meeting link yet/);
        assert.match(email.text, /\/en\/dashboard\/sessions/);

        await saveLink(booking.id, LINK);
        await sendLessonReminders(at("09:57:00"));
        assert.equal(emails().length, 1);
      });

      it("is tried again when it fails, and the reminder in the app is not held up", async (t) => {
        const { booking } = await lesson(slot);
        const log = t.mock.method(console, "error", () => {});
        const broken = t.mock.method(mailer, "sendLessonStartingEmail", async () => {
          throw new Error("Resend took too long");
        });
        assert.equal(await sendLessonReminders(at("09:45:00")), 2);
        assert.equal((await reminders()).length, 2);
        assert.match(
          log.mock.calls[0].arguments[0],
          new RegExp(`^Reminder email ${booking.id}:\\S+ failed: Resend took too long$`),
        );

        broken.mock.restore();
        await sendLessonReminders(at("09:46:00"));
        await sendLessonReminders(at("09:47:00"));
        assert.equal(emails().length, 1);
      });

      it("does not go to a closed account or for a cancelled lesson", async () => {
        const { booking } = await lesson(slot);
        await User.updateOne({ _id: parent.userId }, { status: "suspended" });
        await sendLessonReminders(at("09:50:00"));
        await User.updateOne({ _id: parent.userId }, { status: "active" });
        await Booking.updateOne(
          { _id: booking.id },
          { $set: { skipped: [{ date: "2026-12-02", by: "teacher", at: new Date() }] } },
        );
        await sendLessonReminders(at("09:51:00"));
        assert.equal(emails().length, 0);
      });
    });

    it("asks the teacher for the link when there is none", async () => {
      await lesson(slot, { link: null });
      await sendLessonReminders(at("09:50:00"));
      const texts = (await reminders()).map((notice) => [String(notice.userId), notice.title.en]);
      const text = new Map(texts);
      assert.match(text.get(teacher.id), /Add the Meet link/);
      assert.doesNotMatch(text.get(parent.userId), /Meet link/);
    });

    it("is not sent for a lesson that will not happen", async () => {
      const { booking, assignmentId } = await lesson(slot);
      await User.updateOne({ _id: teacher.id }, { status: "suspended" });
      assert.equal(await sendLessonReminders(at("09:50:00")), 0);
      await User.updateOne({ _id: teacher.id }, { status: "active" });

      await TeacherAssignment.updateOne({ _id: assignmentId }, { status: "ended" });
      assert.equal(await sendLessonReminders(at("09:50:00")), 0);
      await TeacherAssignment.updateOne({ _id: assignmentId }, { status: "active" });

      await api("/consents", {
        method: "POST",
        token: parent.token,
        body: { childId: child.id, status: "withdrawn", policyVersion: "v1" },
      });
      assert.equal(await sendLessonReminders(at("09:50:00")), 0);
      await Booking.updateOne({ _id: booking.id }, { status: "cancelled" });
      assert.equal(await sendLessonReminders(at("09:50:00")), 0);
    });
  });
});
