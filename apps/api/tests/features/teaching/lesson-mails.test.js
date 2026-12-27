// The emails about sessions, to the parent and to the teacher: a request, its answer, a cancel, a seat
// in a group session, 15 minutes before, and at the start. Synthetic names.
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
import Booking from "../../../src/features/teaching/models/Booking.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import User from "../../../src/features/accounts/models/User.js";
import {
  sendLessonReminders,
  sendLessonStarts,
} from "../../../src/features/teaching/services/lessonReminders.js";
// After the helper, because the mailer reads the settings it sets
const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");

const LINK = "https://meet.google.com/abc-defg-hij";
const DAY = 24 * 60 * 60 * 1000;
const EVERY_HOUR = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
  weekday,
  start: "00:00",
  end: "24:00",
}));
// Three days ahead, so no cancel is ever too late
const WEEKDAY = new Date(Date.now() + 3 * DAY).getUTCDay();

describe("the emails about sessions", () => {
  let admin;
  let teacher;
  let teacherEmail;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await Promise.all([Booking.init(), Notification.init(), TeacherAssignment.init()]);
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    await Booking.deleteMany({});
    await Notification.deleteMany({});
    teacher = await makeStaff("teacher");
    teacherEmail = (await User.findById(teacher.id)).email;
    parent = await registerParent();
    child = await createChild(parent.token, { name: "Zaynabtest" });
    const ready = [
      ["/consents", "POST", parent, { childId: child.id, status: "granted", policyVersion: "v1" }],
      ["/teacher/availability", "PUT", teacher, { windows: EVERY_HOUR }],
    ];
    for (const [url, method, who, body] of ready) {
      assert.ok((await api(url, { method, token: who.token, body })).status < 300, url);
    }
    outbox.length = 0;
  });

  const request = async (body = {}) => {
    const res = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday: WEEKDAY, start: "10:00", ...body },
      keepPending: true,
    });
    assert.equal(res.status, 201, JSON.stringify(res.json));
    return res.json.booking.id;
  };
  const patch = async (url, who, body) => {
    const res = await api(url, { method: "PATCH", token: who.token, body });
    assert.equal(res.status, 200, JSON.stringify(res.json));
    return res.json;
  };
  const accept = (id) =>
    patch(`/teacher/bookings/${id}/accept`, teacher, { title: "Surah Al-Fil", url: LINK });

  /** The emails go out after the answer: waits for this many, and that no other follows. */
  async function mails(count) {
    for (let i = 0; i < 150 && outbox.length < count; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    await new Promise((resolve) => setTimeout(resolve, 60));
    const sent = outbox.splice(0);
    const english = sent.map(({ to, email }) => [to, email.subject]);
    assert.equal(sent.length, count, JSON.stringify(english));
    for (const { email } of sent) {
      assert.ok(!`${email.subject}${email.text}${email.html}`.includes(child.name), "no child");
      assert.doesNotMatch(email.text, /undefined|null|NaN|Invalid/);
    }
    const to = (address) => sent.filter((mail) => mail.to === address).map(({ email }) => email);
    return { parent: to(parent.email), teacher: to(teacherEmail) };
  }
  /** One email each, with these titles. */
  async function both(parentTitle, teacherTitle) {
    const sent = await mails(2);
    assert.match(sent.parent[0].subject, new RegExp(parentTitle));
    assert.match(sent.teacher[0].subject, new RegExp(teacherTitle));
    return { parent: sent.parent[0].text, teacher: sent.teacher[0].text };
  }
  const accepted = async () => {
    const id = await request();
    await accept(id);
    await mails(3);
    return id;
  };

  it("a request goes to the teacher, and the answer to both", async () => {
    const id = await request();
    const asked = await mails(1);
    assert.match(asked.teacher[0].subject, /new session request/);
    assert.match(asked.teacher[0].text, /\/en\/teacher\/sessions/);

    await accept(id);
    const text = await both("Your session is confirmed", "You have accepted a session request");
    assert.match(text.teacher, /Topic: Surah Al-Fil/);
    assert.doesNotMatch(text.teacher, /meet\.google/);
  });

  it("a declined request goes to both", async () => {
    const id = await request();
    await mails(1);
    await patch(`/teacher/bookings/${id}/decline`, teacher);
    const text = await both(
      "Your session request was not accepted",
      "You have declined a session request",
    );
    assert.match(text.parent, /Day: Every /);
  });

  it("a withdrawn request is not called a cancelled session", async () => {
    const id = await request();
    await mails(1);
    await patch(`/children/${child.id}/bookings/${id}/cancel`, parent);
    await both("Your session request has been withdrawn", "A session request has been withdrawn");
  });

  it("one cancelled session goes to both, and says who cancelled", async () => {
    const id = await accepted();
    const { date } = (await api(`/children/${child.id}/bookings`, { token: parent.token })).json
      .bookings[0].nextLesson;
    await patch(`/children/${child.id}/bookings/${id}/lessons/${date}/cancel`, parent);
    const text = await both("Your session has been cancelled", "Your session has been cancelled");
    assert.match(text.parent, /you have cancelled the session below/);
    assert.match(text.teacher, /The parent has cancelled the session below/);
    for (const one of Object.values(text)) assert.match(one, /Only this date is affected/);
  });

  it("the weekly session cancelled by the teacher goes to both", async () => {
    const id = await accepted();
    await patch(`/teacher/bookings/${id}/cancel`, teacher);
    const text = await both("Your session has been cancelled", "Your session has been cancelled");
    assert.match(text.parent, /the teacher has cancelled the session below/);
    assert.match(text.teacher, /you have cancelled the session below/);
    for (const one of Object.values(text)) assert.match(one, /This ends the weekly booking/);
  });

  it("tells both when an admin ends the assignment", async () => {
    const id = await accepted();
    const { json } = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: child.id },
    });
    await Booking.updateOne({ _id: id }, { $set: { assignmentId: json.assignment.id } });
    await patch(`/admin/teacher-assignments/${json.assignment.id}/end`, admin);
    const text = await both("Your session has been cancelled", "Your session has been cancelled");
    for (const one of Object.values(text)) assert.match(one, /The Tibyan Kids team has cancelled/);
  });

  it("a cancel stays when the email fails, and the log has no address", async (t) => {
    const id = await accepted();
    const log = t.mock.method(console, "error", () => {});
    t.mock.method(mailer, "sendLessonNoticeEmail", async () => {
      throw new Error("Resend took too long");
    });
    await patch(`/teacher/bookings/${id}/cancel`, teacher);
    await mails(0);
    assert.equal((await Booking.findById(id)).status, "cancelled");
    assert.equal(log.mock.callCount(), 2);
    assert.doesNotMatch(JSON.stringify(log.mock.calls.map((call) => call.arguments)), /@/);
  });

  describe("around the start", () => {
    // Wednesday 2 December 2026, 10:00 UTC
    const at = (time) => new Date(`2026-12-02T${time}Z`);
    const teachers = () => outbox.filter(({ to }) => to === teacherEmail).map(({ email }) => email);

    async function wednesday({ link = LINK } = {}) {
      const id = await request({ weekday: 3 });
      await accept(id);
      await mails(3);
      await Booking.updateOne({ _id: id }, { $set: { meetingUrl: link, startsOn: null } });
      await Notification.deleteMany({});
      return id;
    }

    it("reminds the teacher once, 15 minutes before, with a button to the app", async () => {
      await wednesday();
      for (const time of ["09:44:59", "09:45:00", "09:46:00", "09:59:00"]) {
        await sendLessonReminders(at(time));
      }
      assert.equal(teachers().length, 1);
      const [{ subject, text }] = teachers();
      assert.match(subject, /your session starts soon/);
      assert.match(text, /join from your sessions page/);
      assert.match(text, /\/en\/teacher\/sessions/);
      assert.doesNotMatch(text, /meet\.google/);
    });

    it("asks at once for a link that is missing", async () => {
      await wednesday({ link: null });
      await sendLessonReminders(at("09:45:00"));
      assert.equal(outbox.length, 1, "the parent's waits for the link");
      assert.match(teachers()[0].text, /The meeting link has not been added yet/);
    });

    it("tells the teacher once when it starts, in the app and by email", async () => {
      const id = await wednesday();
      assert.equal(await sendLessonStarts(at("09:59:59")), 0);
      // Two servers at the same moment
      const runs = await Promise.all([1, 2].map(() => sendLessonStarts(at("10:00:00"))));
      assert.equal(runs[0] + runs[1], 1);
      assert.equal(await sendLessonStarts(at("10:01:00")), 0);

      const notices = await Notification.find({ type: "lesson_started" }).lean();
      assert.equal(notices.length, 1);
      assert.equal(String(notices[0].userId), teacher.id);
      assert.equal(String(notices[0].bookingId), id);
      assert.ok(outbox.every(({ to }) => to === teacherEmail));
      assert.match(teachers()[0].subject, /Your session has started/);
    });

    it("is not told long after the start, or for a cancelled session", async () => {
      const id = await wednesday();
      assert.equal(await sendLessonStarts(at("10:10:00")), 0);
      await Booking.updateOne(
        { _id: id },
        { $set: { skipped: [{ date: "2026-12-02", by: "teacher", at: new Date() }] } },
      );
      assert.equal(await sendLessonStarts(at("10:00:00")), 0);
      assert.equal(outbox.length, 0);
    });
  });

  describe("group sessions", () => {
    const START = new Date(Date.now() + 2 * DAY);
    const made = async () => {
      const res = await api("/teacher/group-sessions", {
        method: "POST",
        token: teacher.token,
        body: {
          title: "Tajweed together",
          subject: "quran",
          startsAt: START.toISOString(),
          minutes: 45,
          seats: 2,
          meetingUrl: `https://meet.google.com/grp-${Math.random()
            .toString(36)
            .replace(/[^a-z]/g, "")
            .padEnd(4, "x")
            .slice(0, 4)}-pgr`,
        },
      });
      assert.equal(res.status, 201, JSON.stringify(res.json));
      const { id } = res.json.session;
      const seat = await api(`/children/${child.id}/group-sessions/${id}/enroll`, {
        method: "POST",
        token: parent.token,
      });
      assert.equal(seat.status, 201);
      return id;
    };

    it("a seat taken and given back goes to both", async () => {
      const id = await made();
      const text = await both(
        "Your child's seat is confirmed",
        "New booking in your group session",
      );
      assert.match(text.parent, /Topic: Tajweed together/);
      await patch(`/children/${child.id}/group-sessions/${id}/leave`, parent);
      await both(
        "Your child's seat has been cancelled",
        "A seat in your group session was cancelled",
      );
    });

    it("a cancelled one goes to the families in it and the teacher", async () => {
      const id = await made();
      await mails(2);
      await patch(`/teacher/group-sessions/${id}/cancel`, teacher);
      const text = await both("Your session has been cancelled", "Your session has been cancelled");
      assert.match(text.parent, /the teacher has cancelled the session below/);
      assert.doesNotMatch(text.parent, /weekly/);
    });

    it("tells the teacher when it starts", async () => {
      await made();
      await mails(2);
      assert.equal(await sendLessonStarts(START), 1);
      assert.equal(await sendLessonStarts(START), 0);
      const sent = await mails(1);
      assert.match(sent.teacher[0].subject, /Your session has started/);
    });
  });
});
