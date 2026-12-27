// The teacher side (BE-08): assignments by a platform admin, the teacher's weekly hours, weekly
// bookings by parents, and security gate 2 (a teacher sees only assigned children).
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
import Family from "../../../src/features/accounts/models/Family.js";
import GroupSession from "../../../src/features/teaching/models/GroupSession.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherAvailability from "../../../src/features/teaching/models/TeacherAvailability.js";
import User from "../../../src/features/accounts/models/User.js";
// Loaded after the test helper, because the mailer reads the settings the helper sets.
const { mailer, outbox } = await import("../../../src/shared/email/mailer.js");

describe("the teacher side (BE-08)", () => {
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
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    otherParent = await registerParent();
    child = await activeChild(parent);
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

  const assign = (teacherId = teacher.id, childId = child.id, token = admin.token) =>
    api("/admin/teacher-assignments", { method: "POST", token, body: { teacherId, childId } });
  const endAssignment = (id) =>
    api(`/admin/teacher-assignments/${id}/end`, { method: "PATCH", token: admin.token });
  const setHours = (windows, who = teacher) =>
    api("/teacher/availability", { method: "PUT", token: who.token, body: { windows } });
  const book = (body, owner = parent, childId = child.id) =>
    api(`/children/${childId}/bookings`, {
      method: "POST",
      token: owner.token,
      body: { teacherId: teacher.id, weekday: 1, start: "16:00", ...body },
    });
  const MONDAY_AFTERNOON = [{ weekday: 1, start: "15:00", end: "18:00" }];

  describe("assignments (platform admin)", () => {
    it("assigns a teacher to a child, once, and writes it to the audit log", async () => {
      const res = await assign();
      assert.equal(res.status, 201);
      assert.equal(res.json.assignment.status, "active");
      assert.equal((await assign()).status, 409);

      const events = await AuditEvent.find({ action: "teacher.assigned" }).lean();
      assert.equal(events.length, 1);
      assert.equal(String(events[0].targetId), child.id);
      assert.equal(String(events[0].actorId), admin.id);
    });

    it("only a platform admin can assign, and only a teacher to a child with consent", async () => {
      assert.equal((await assign(teacher.id, child.id, parent.token)).status, 403);
      assert.equal((await assign(teacher.id, child.id, teacher.token)).status, 403);
      // Not a teacher
      const reviewer = await makeStaff("reviewer");
      assert.equal((await assign(reviewer.id)).status, 404);
      // No consent yet
      const waiting = await createChild(parent.token);
      assert.equal((await assign(teacher.id, waiting.id)).status, 409);
      // Unknown child
      assert.equal((await assign(teacher.id, String(new mongoose.Types.ObjectId()))).status, 404);
      // An operator instead of an id
      const bad = await api("/admin/teacher-assignments", {
        method: "POST",
        token: admin.token,
        body: { teacherId: { $ne: null }, childId: child.id },
      });
      assert.equal(bad.status, 400);
      assert.equal(await TeacherAssignment.countDocuments(), 0);
    });

    it("ending an assignment cancels its weekly lessons and is audited", async () => {
      const { assignment } = (await assign()).json;
      await setHours(MONDAY_AFTERNOON);
      assert.equal((await book({})).status, 201);

      const res = await endAssignment(assignment.id);
      assert.equal(res.status, 200);
      assert.equal(res.json.bookingsCancelled, 1);
      const booking = await Booking.findOne({ childId: child.id }).lean();
      assert.equal(booking.status, "cancelled");
      assert.equal(booking.cancelReason, "assignment_ended");
      assert.equal(await AuditEvent.countDocuments({ action: "teacher.unassigned" }), 1);

      assert.equal((await endAssignment(assignment.id)).status, 409);
      assert.equal((await endAssignment(String(new mongoose.Types.ObjectId()))).status, 404);
      // A new assignment is possible after the old one ended
      assert.equal((await assign()).status, 201);
    });

    it("lists assignments with filters, and refuses operators in the query", async () => {
      await assign();
      await assign(otherTeacher.id);
      const all = await api("/admin/teacher-assignments", { token: admin.token });
      assert.equal(all.json.assignments.length, 2);
      for (const assignment of all.json.assignments) {
        assert.equal(assignment.childId, child.id);
        assert.equal(typeof assignment.childName, "string");
        assert.ok(assignment.childName);

        const assignedTeacher = await User.findById(assignment.teacherId).lean();

        assert.equal(assignment.teacherName, assignedTeacher.name ?? null);
      }
      const one = await api(`/admin/teacher-assignments?teacherId=${teacher.id}`, {
        token: admin.token,
      });
      assert.deepEqual(
        one.json.assignments.map((a) => a.teacherId),
        [teacher.id],
      );
      const bad = await api("/admin/teacher-assignments?teacherId[$ne]=x", { token: admin.token });
      assert.equal(bad.status, 400);
    });
  });

  describe("weekly hours (teacher)", () => {
    it("are set and read back as HH:MM", async () => {
      const res = await setHours([
        { weekday: 3, start: "09:00", end: "12:00" },
        { weekday: 1, start: "15:00", end: "18:00" },
      ]);
      assert.equal(res.status, 200);
      const read = await api("/teacher/availability", { token: teacher.token });
      assert.deepEqual(read.json.windows, [
        { weekday: 1, start: "15:00", end: "18:00" },
        { weekday: 3, start: "09:00", end: "12:00" },
      ]);
    });

    it("refuses overlapping, backwards or odd times", async () => {
      const overlap = await setHours([
        { weekday: 1, start: "09:00", end: "11:00" },
        { weekday: 1, start: "10:00", end: "12:00" },
      ]);
      assert.equal(overlap.status, 400);
      assert.equal((await setHours([{ weekday: 1, start: "12:00", end: "09:00" }])).status, 400);
      assert.equal((await setHours([{ weekday: 1, start: "09:10", end: "10:00" }])).status, 400);
      assert.equal((await setHours([{ weekday: 7, start: "09:00", end: "10:00" }])).status, 400);
      assert.equal(await TeacherAvailability.countDocuments(), 0);
    });

    it("cannot drop hours that a weekly lesson still uses", async () => {
      await assign();
      await setHours(MONDAY_AFTERNOON);
      await book({});
      const res = await setHours([{ weekday: 2, start: "15:00", end: "18:00" }]);
      assert.equal(res.status, 409);
      assert.equal(res.json.bookings.length, 1);
    });

    it("are for teachers only", async () => {
      assert.equal((await setHours(MONDAY_AFTERNOON, parent)).status, 403);
    });
  });

  describe("weekly lessons (parent)", () => {
    beforeEach(async () => {
      await assign();
      await setHours(MONDAY_AFTERNOON);
    });

    it("books a lesson inside the teacher's hours and lists it", async () => {
      const res = await book({});
      assert.equal(res.status, 201);
      assert.deepEqual(
        {
          weekday: res.json.booking.weekday,
          start: res.json.booking.start,
          end: res.json.booking.end,
        },
        { weekday: 1, start: "16:00", end: "16:30" },
      );
      const list = await api(`/children/${child.id}/bookings`, { token: parent.token });
      assert.equal(list.json.bookings.length, 1);
    });

    // The email goes out after the answer, so the test waits for it
    const until = async (done) => {
      for (let i = 0; i < 100 && !done(); i += 1) await new Promise((r) => setTimeout(r, 20));
      assert.ok(done(), "nothing happened in time");
    };

    // A request, then the teacher's accept: the parent is emailed only once the lesson is on
    const request = (body) =>
      api(`/children/${child.id}/bookings`, {
        method: "POST",
        token: parent.token,
        body: { teacherId: teacher.id, weekday: 1, start: "16:00", ...body },
        keepPending: true,
      });
    const accept = (id) =>
      api(`/teacher/bookings/${id}/accept`, {
        method: "PATCH",
        token: teacher.token,
        body: { title: "Surah Al-Fil", url: "https://meet.google.com/abc-defg-hij" },
      });

    it("emails the parent the details when the teacher accepts, in the family's time zone, without the child's name", async () => {
      await assign();
      await setHours(MONDAY_AFTERNOON);
      await User.updateOne({ _id: teacher.id }, { $set: { name: "Maryam" } });
      await User.updateOne({ _id: parent.userId }, { $set: { name: "Parent" } });
      await Family.updateOne({ _id: parent.familyId }, { $set: { timeZone: "America/New_York" } });
      const { name: childName } = child;
      outbox.length = 0;

      const requested = await request({ topic: "Al-Fil please" });
      assert.equal(requested.status, 201);
      await new Promise((resolve) => setTimeout(resolve, 100));
      const toParent = () => outbox.filter((mail) => mail.to === parent.email);
      assert.equal(toParent().length, 0, "nothing while it is a request");
      const res = await accept(requested.json.booking.id);
      assert.equal(res.status, 200);
      await until(() => toParent().length > 0);
      assert.equal(toParent().length, 1);
      const [{ to, email }] = toParent();
      assert.equal(to, (await User.findById(parent.userId)).email);

      const first = new Date(res.json.booking.nextLesson.startsAt);
      const time = new Intl.DateTimeFormat("en", {
        timeZone: "America/New_York",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
      }).format(first);
      for (const text of ["Maryam", "Surah Al-Fil", "30 minutes", `${time} (Eastern Time)`]) {
        assert.ok(email.text.includes(text), text);
        assert.ok(email.html.includes(text), text);
      }
      assert.ok(!`${email.subject}${email.text}${email.html}`.includes(childName));
    });

    it("sends no email when nothing is booked, and keeps the booking when the email fails", async (t) => {
      await assign();
      await setHours(MONDAY_AFTERNOON);
      outbox.length = 0;
      // Off the hour grid: nothing is booked
      assert.equal((await book({ start: "09:17" })).status, 400);

      const log = t.mock.method(console, "error", () => {});
      t.mock.method(mailer, "sendLessonBookedEmail", async () => {
        throw new Error("Resend took too long");
      });
      const res = await accept((await request({})).json.booking.id);
      assert.equal(res.status, 200);
      await until(() => log.mock.callCount() > 0);
      assert.equal(
        log.mock.calls[0].arguments[0],
        `Email for booking ${res.json.booking.id} failed: Resend took too long`,
      );
      assert.equal(await Booking.countDocuments({ status: "active" }), 1);
      assert.equal(outbox.filter((mail) => mail.to === parent.email).length, 0);
    });

    it("shows the child's teachers with their hours and taken times, not who took them", async () => {
      const sibling = await activeChild(parent);
      await assign(teacher.id, sibling.id);
      await book({}, parent, sibling.id);

      const res = await api(`/children/${child.id}/teachers`, { token: parent.token });
      assert.equal(res.status, 200);
      assert.equal(res.json.bookingMinutes, 30);
      const [shown] = res.json.teachers;
      assert.equal(shown.id, teacher.id);
      assert.deepEqual(shown.windows, MONDAY_AFTERNOON);
      assert.deepEqual(shown.taken, [{ weekday: 1, start: "16:00" }]);
    });

    it("asks for a time outside the hours, and refuses one off the grid or already taken", async () => {
      // Outside the teacher's hours (Pick another time): a request the teacher answers
      const late = await book({ start: "18:00" }); // ends after 18:00
      assert.equal(late.status, 201);
      assert.equal(late.json.booking.outsideHours, true);
      assert.equal((await book({ start: "16:17" })).status, 400);

      const sibling = await activeChild(parent);
      await assign(teacher.id, sibling.id);
      assert.equal((await book({}, parent, sibling.id)).status, 201);
      assert.equal((await book({})).status, 409);
    });

    it("gives one lesson when the same time is booked at the same moment", async () => {
      const sibling = await activeChild(parent);
      await assign(teacher.id, sibling.id);
      const answers = await Promise.all([book({}), book({}, parent, sibling.id)]);
      assert.deepEqual(answers.map((a) => a.status).sort(), [201, 409]);
      assert.equal(await Booking.countDocuments({ status: "active" }), 1);
    });

    it("a group session makes the teacher busy: shown as busy, and it cannot be booked", async () => {
      const list = () => api(`/children/${child.id}/teachers`, { token: parent.token });
      const mine = (res) => res.json.teachers.find((t) => String(t.id) === String(teacher.id));
      const before = mine(await list());
      const slot = before.freeSlots[0];
      assert.equal(before.busySlots.length, 0);

      const startsAt = new Date(slot.startsAt);
      await GroupSession.create({
        teacherId: teacher.id,
        title: "Group",
        subject: "quran",
        startsAt,
        minutes: 30,
        endsAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
        seats: 4,
      });

      const after = mine(await list());
      assert.ok(after.busySlots.some((busy) => busy.startsAt === slot.startsAt));
      assert.ok(!after.freeSlots.some((free) => free.startsAt === slot.startsAt));
      const res = await book({ weekday: slot.weekday, start: slot.start });
      assert.equal(res.status, 409);

      // A lesson already booked is busy too, for this teacher
      const other = after.freeSlots[0];
      assert.equal((await book({ weekday: other.weekday, start: other.start })).status, 201);
      const booked = mine(await list());
      assert.ok(booked.busySlots.some((busy) => busy.startsAt === other.startsAt));
      // Outside the teacher's hours is a request the teacher answers
      const outside = await book({ weekday: 1, start: "19:00" });
      assert.equal(outside.status, 201);
      assert.equal(outside.json.booking.outsideHours, true);
    });

    it("any active teacher with weekly hours, and only for the parent's own child", async () => {
      // A teacher without hours is not offered and cannot be booked
      assert.equal((await book({ teacherId: otherTeacher.id })).status, 404);
      const before = await api(`/children/${child.id}/teachers`, { token: parent.token });
      assert.ok(!before.json.teachers.some((t) => String(t.id) === String(otherTeacher.id)));

      // With hours, the parent sees them and can book them, no admin step
      await setHours(MONDAY_AFTERNOON, otherTeacher);
      const after = await api(`/children/${child.id}/teachers`, { token: parent.token });
      assert.ok(after.json.teachers.some((t) => String(t.id) === String(otherTeacher.id)));
      assert.equal((await book({ teacherId: otherTeacher.id })).status, 201);
      // The child becomes their student only when the first session starts (assignAtStart.js)
      assert.equal(await TeacherAssignment.isAssigned(otherTeacher.id, child.id), false);
      assert.equal((await book({}, otherParent)).status, 404);

      // A suspended teacher cannot be booked
      await User.updateOne({ _id: teacher.id }, { status: "suspended" });
      assert.equal((await book({})).status, 404);
    });

    it("the parent cancels a lesson, and the time is free again", async () => {
      // Two days away, so it is in time whatever day the tests run (15 minutes, lesson-cancel.test.js)
      const weekday = (new Date().getUTCDay() + 2) % 7;
      await setHours([{ weekday, start: "15:00", end: "18:00" }]);
      const { booking } = (await book({ weekday })).json;
      const cancel = (owner) =>
        api(`/children/${child.id}/bookings/${booking.id}/cancel`, {
          method: "PATCH",
          token: owner.token,
        });
      assert.equal((await cancel(otherParent)).status, 404);
      // Nor through the other parent's own child
      const theirs = await activeChild(otherParent);
      const through = await api(`/children/${theirs.id}/bookings/${booking.id}/cancel`, {
        method: "PATCH",
        token: otherParent.token,
      });
      assert.equal(through.status, 404);
      assert.equal((await cancel(parent)).status, 200);
      assert.equal((await cancel(parent)).status, 404);
      assert.equal((await book({ weekday })).status, 201);
    });
  });

  describe("what a teacher sees (security gate 2)", () => {
    it("only assigned children, with the limited fields", async () => {
      const { assignment } = (await assign()).json;
      await activeChild(otherParent); // not assigned

      const list = await api("/teacher/children", { token: teacher.token });
      assert.equal(list.status, 200);
      assert.deepEqual(
        list.json.children.map((c) => c.id),
        [child.id],
      );
      assert.deepEqual(Object.keys(list.json.children[0]).sort(), [
        "ageBand",
        "arabicLevel",
        "current",
        "id",
        "lastReview",
        "level",
        "messagesSent",
        "name",
        "nickname",
        "quranLevel",
      ]);

      const one = await api(`/teacher/children/${child.id}`, { token: teacher.token });
      assert.equal(one.status, 200);
      assert.equal(one.json.child.dateOfBirth, undefined);

      // After the assignment ends, nothing
      await endAssignment(assignment.id);
      assert.equal(
        (await api("/teacher/children", { token: teacher.token })).json.children.length,
        0,
      );
      assert.equal(
        (await api(`/teacher/children/${child.id}`, { token: teacher.token })).status,
        404,
      );
    });

    it("another teacher's child is 404, and the attempt is audited", async () => {
      await assign();
      const res = await api(`/teacher/children/${child.id}`, { token: otherTeacher.token });
      assert.equal(res.status, 404);
      const events = await AuditEvent.find({ action: "access.denied", targetId: child.id }).lean();
      assert.equal(events.length, 1);
      assert.equal(String(events[0].actorId), otherTeacher.id);
      // A made-up id is 404 too, with no audit event about a child
      const unknown = String(new mongoose.Types.ObjectId());
      assert.equal(
        (await api(`/teacher/children/${unknown}`, { token: otherTeacher.token })).status,
        404,
      );
      assert.equal(
        (await api("/teacher/children/not-an-id", { token: teacher.token })).status,
        404,
      );
    });

    it("nothing while the consent is withdrawn or the family is suspended", async () => {
      await assign();
      await setHours(MONDAY_AFTERNOON);
      await book({});

      const parentFamily = await Family.findOne({ parentId: parent.userId });
      await Family.updateOne({ _id: parentFamily._id }, { status: "suspended" });
      assert.equal(
        (await api("/teacher/children", { token: teacher.token })).json.children.length,
        0,
      );
      assert.equal(
        (await api("/teacher/bookings", { token: teacher.token })).json.bookings.length,
        0,
      );
      assert.equal(
        (await api(`/teacher/children/${child.id}`, { token: teacher.token })).status,
        404,
      );
      await Family.updateOne({ _id: parentFamily._id }, { status: "active" });

      const withdraw = await api("/consents", {
        method: "POST",
        token: parent.token,
        body: { childId: child.id, status: "withdrawn", policyVersion: "v1" },
      });
      assert.equal(withdraw.status, 201);
      assert.equal(
        (await api("/teacher/children", { token: teacher.token })).json.children.length,
        0,
      );
    });

    it("lists the teacher's lessons with the child's limited fields", async () => {
      await assign();
      await setHours(MONDAY_AFTERNOON);
      await book({});
      const res = await api("/teacher/bookings", { token: teacher.token });
      assert.equal(res.status, 200);
      assert.equal(res.json.bookings.length, 1);
      assert.equal(res.json.bookings[0].child.id, child.id);
      assert.equal(res.json.bookings[0].child.dateOfBirth, undefined);
      // Another teacher sees none of them
      assert.equal(
        (await api("/teacher/bookings", { token: otherTeacher.token })).json.bookings.length,
        0,
      );
    });

    it("parents and admins cannot use the teacher routes", async () => {
      assert.equal((await api("/teacher/children", { token: parent.token })).status, 403);
      assert.equal((await api("/teacher/children", { token: admin.token })).status, 403);
    });
  });
});
