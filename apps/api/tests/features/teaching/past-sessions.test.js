// The parent's "Past sessions" (FE-08): GET /children/:id/sessions/past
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
import Child from "../../../src/features/children/models/Child.js";
import Family from "../../../src/features/accounts/models/Family.js";
import GroupEnrollment from "../../../src/features/teaching/models/GroupEnrollment.js";
import GroupSession from "../../../src/features/teaching/models/GroupSession.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import SessionNote from "../../../src/features/teaching/models/SessionNote.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import User from "../../../src/features/accounts/models/User.js";
import { addDays, dayOf, startOfDay } from "../../../src/shared/days.js";
import { weekdayOf } from "../../../src/features/tasks/services/planDay.js";

const oid = (id) => new mongoose.Types.ObjectId(String(id));
const HOUR = 60 * 60 * 1000;

describe("the parent's past sessions (FE-08)", () => {
  let teacher;
  let parent;
  let child;
  let familyId;
  // Always over, whatever time the tests run (they run in UTC)
  const yesterday = () => addDays(dayOf(new Date(), "UTC"), -1);
  const at = (day, hour) => new Date(startOfDay(day, "UTC").getTime() + hour * HOUR);

  before(async () => {
    await startTestApp();
    await SessionNote.init();
    await Notification.init();
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [Booking, GroupSession, GroupEnrollment, SessionNote, TeacherAssignment])
      await Model.deleteMany({});
    await AuditEvent.collection.deleteMany({});
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    ({ familyId } = await Child.findById(child.id).lean());
  });

  const consent = (owner, c, status) =>
    api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: c.id, status, policyVersion: "v1" },
    });
  async function activeChild(owner) {
    const made = await createChild(owner.token);
    await consent(owner, made, "granted");
    return made;
  }

  /** A weekly lesson of yesterday's weekday, made 15 days ago: three lessons are over. */
  async function weekly(more = {}) {
    const { insertedId } = await Booking.collection.insertOne({
      childId: oid(child.id),
      familyId,
      teacherId: oid(teacher.id),
      assignmentId: oid("b".repeat(24)),
      weekday: weekdayOf(yesterday()),
      start: 60,
      minutes: 30,
      timeZone: "UTC",
      topic: "Short surahs",
      topics: [],
      skipped: [],
      status: "active",
      cancelledAt: null,
      createdAt: at(addDays(yesterday(), -14), 0),
      ...more,
    });
    return insertedId;
  }
  async function group({ startsAt = at(yesterday(), 5), seat = {}, ...more } = {}) {
    const { insertedId } = await GroupSession.collection.insertOne({
      teacherId: oid(teacher.id),
      title: "Arabic letters",
      subject: "arabic",
      startsAt,
      endsAt: new Date(startsAt.getTime() + HOUR),
      minutes: 60,
      seats: 5,
      status: "active",
      ...more,
    });
    if (seat) {
      await GroupEnrollment.collection.insertOne({
        sessionId: insertedId,
        childId: oid(child.id),
        familyId,
        status: seat.cancelledAt ? "cancelled" : "active",
        cancelledAt: null,
        ...seat,
      });
    }
    return insertedId;
  }
  const past = (query = "", { who = parent, c = child } = {}) =>
    api(`/children/${c.id}/sessions/past${query}`, { token: who.token });
  const titles = async () => (await past()).json.sessions.map((session) => session.title);

  it("lists the weekly lessons and the group sessions together, newest first", async () => {
    const bookingId = await weekly();
    const groupId = await group();
    const res = await past();
    assert.equal(res.status, 200);
    const [first, second, ...older] = res.json.sessions;
    const by = { id: teacher.id, name: second.teacher.name };

    assert.deepEqual(first, {
      kind: "group",
      groupSessionId: String(groupId),
      startsAt: at(yesterday(), 5).toISOString(),
      endsAt: at(yesterday(), 6).toISOString(),
      title: "Arabic letters",
      subject: "arabic",
      joined: null,
      note: null,
      teacher: by,
      hasRecording: false,
    });
    assert.deepEqual(second, {
      kind: "weekly",
      bookingId: String(bookingId),
      date: yesterday(),
      startsAt: at(yesterday(), 1).toISOString(),
      endsAt: at(yesterday(), 1.5).toISOString(),
      title: "Short surahs",
      subject: null,
      joined: { teacher: false, child: false },
      note: null,
      teacher: by,
      hasRecording: false,
    });
    assert.deepEqual(
      older.map((lesson) => lesson.date),
      [addDays(yesterday(), -7), addDays(yesterday(), -14)],
    );
    // Never the link, and never another child
    assert.doesNotMatch(JSON.stringify(res.json), /meet|enroll|seats|children/i);
  });

  it("says who joined a weekly lesson", async () => {
    const bookingId = await weekly();
    const join = (actorRole, createdAt) =>
      AuditEvent.collection.insertOne({
        action: "lesson.joined",
        actorRole,
        targetType: "Booking",
        targetId: bookingId,
        createdAt,
      });
    await join("teacher", at(yesterday(), 1));
    await join("child", at(yesterday(), 1));
    await join("teacher", at(addDays(yesterday(), -7), 1));
    // Long after the lesson
    await join("parent", at(addDays(yesterday(), -7), 9));
    const joined = (await past()).json.sessions.map((lesson) => lesson.joined);
    assert.deepEqual(joined, [
      { teacher: true, child: true },
      { teacher: true, child: false },
      { teacher: false, child: false },
    ]);
  });

  it("keeps what happened before a cancel, and leaves out what did not happen", async () => {
    await weekly({
      topic: "ended",
      status: "cancelled",
      cancelledAt: at(addDays(yesterday(), -7), 9),
      skipped: [{ date: addDays(yesterday(), -14) }],
    });
    assert.deepEqual(await titles(), ["ended"]);
  });

  it("shows only the group sessions the child was in", async () => {
    const start = at(yesterday(), 5);
    await group({
      title: "left after it",
      seat: { cancelledAt: new Date(start.getTime() + HOUR) },
    });
    await group({ title: "left before it", seat: { cancelledAt: new Date(start - HOUR) } });
    await group({ title: "no seat", seat: null });
    await group({ title: "cancelled", status: "cancelled" });
    await group({ title: "tomorrow", startsAt: at(addDays(yesterday(), 2), 5) });
    assert.deepEqual(await titles(), ["left after it"]);
  });

  it("shows a session once when the seat was given back and taken again", async () => {
    const sessionId = await group();
    await GroupEnrollment.collection.insertOne({
      sessionId,
      childId: oid(child.id),
      familyId,
      status: "cancelled",
      cancelledAt: new Date(),
    });
    assert.equal((await titles()).length, 1);
  });

  it("counts the days where the family lives", async () => {
    // 01:00 in UTC is still the day before in New York
    await Family.updateOne({ _id: familyId }, { $set: { timeZone: "America/New_York" } });
    await weekly();
    const day = yesterday();
    const dates = async (from, to) =>
      (await past(`?from=${from}&to=${to}`)).json.sessions.map((lesson) => lesson.date);
    assert.deepEqual(await dates(addDays(day, -1), addDays(day, -1)), [day]);
    assert.deepEqual(await dates(day, day), []);
    assert.equal((await past()).json.familyTimeZone, "America/New_York");
  });

  it("checks the range", async () => {
    const today = dayOf(new Date(), "UTC");
    const { from, to } = (await past()).json;
    assert.deepEqual([from, to], [addDays(today, -28), today]);
    for (const query of [
      "?from=2026-01-02&to=2026-01-01",
      "?from=2026-01-01&to=2026-06-01",
      "?from=yesterday",
      "?from[$gt]=2026-01-01",
      "?child=1",
    ]) {
      assert.equal((await past(query)).status, 400, query);
    }
  });

  it("is only for the child's own parent, with consent", async () => {
    await weekly();
    const stranger = await registerParent();
    assert.equal((await past("", { who: stranger })).status, 404);
    assert.equal((await past("", { who: teacher })).status, 403);
    assert.equal((await past("", { who: {} })).status, 401);

    const sibling = await activeChild(parent);
    assert.deepEqual((await past("", { c: sibling })).json.sessions, []);

    await consent(parent, child, "withdrawn");
    assert.equal((await past()).status, 403);
  });

  describe("the teacher's note", () => {
    const write = (path, text, who = teacher) =>
      api(`/teacher/${path}`, { method: "PUT", token: who.token, body: { text } });
    const reply = (id, text, who = parent, c = child) =>
      api(`/children/${c.id}/session-notes/${id}/reply`, {
        method: "POST",
        token: who.token,
        body: { text },
      });
    /** The note's session goes to the parent: its path up to the session, then /submit. */
    const submit = (path, who = teacher) =>
      api(`/teacher/${path.replace(/(\/children\/\w+)?\/note$/, "")}/submit`, {
        method: "POST",
        token: who.token,
      });
    const assign = () =>
      TeacherAssignment.collection.insertOne({
        teacherId: oid(teacher.id),
        childId: oid(child.id),
        familyId,
        status: "active",
      });

    it("is written after a weekly lesson, and the parent replies once", async () => {
      const bookingId = await weekly();
      const path = `bookings/${bookingId}/lessons/${yesterday()}/note`;
      // Only a teacher who still has the child
      assert.equal((await write(path, "Well read")).status, 404);
      await assign();
      assert.equal((await write(path, "Well read")).status, 200);
      assert.equal((await write(path, "Very well read")).status, 200);
      assert.equal((await submit(path)).status, 200);
      const [first, second] = (await past()).json.sessions;
      assert.equal(first.note.text, "Very well read");
      assert.equal(first.note.reply, null);
      assert.equal(second.note, null);

      const stranger = await registerParent();
      const other = await activeChild(stranger);
      assert.equal((await reply(first.note.id, "Mine?", stranger, other)).status, 404);
      const answers = await Promise.all([
        reply(first.note.id, "Thanks"),
        reply(first.note.id, "Hi"),
      ]);
      assert.deepEqual(answers.map((res) => res.status).sort(), [201, 409]);
      // Nobody changes what was already submitted
      assert.equal((await write(path, "Changed")).status, 409);
      const lessons = await api("/teacher/lessons/past", { token: teacher.token });
      assert.ok(lessons.json.lessons[0].note.reply.text);
    });

    it("is the teacher's draft until they submit it, and locked after that", async () => {
      const bookingId = await weekly();
      await assign();
      const path = `bookings/${bookingId}/lessons/${yesterday()}/note`;
      const remove = () => api(`/teacher/${path}`, { method: "DELETE", token: teacher.token });
      const notices = () => Notification.countDocuments({ type: "session_note" });

      const empty = await submit(path);
      assert.deepEqual([empty.status, empty.json.error], [409, "nothing_to_submit"]);
      assert.equal((await remove()).status, 404);

      await Notification.deleteMany({});
      const { note } = (await write(path, "Well raed")).json;
      assert.equal(note.submitted, false);
      // The parent neither sees it, nor is told, nor can answer it
      assert.equal((await past()).json.sessions[0].note, null);
      assert.equal(await notices(), 0);
      assert.equal((await reply(note.id, "Hm?")).status, 404);
      const edited = (await write(path, "Well read")).json.note;
      assert.deepEqual([edited.id, edited.text], [note.id, "Well read"]);

      // A draft can be deleted and written again
      assert.equal((await remove()).status, 204);
      await write(path, "Well read");
      assert.equal((await submit(path, await makeStaff("teacher"))).status, 404);
      assert.equal((await submit(path, parent)).status, 403);
      const sent = await submit(path);
      assert.equal(sent.status, 200);
      assert.equal(sent.json.note.submitted, true);
      assert.equal((await past()).json.sessions[0].note.text, "Well read");
      assert.equal(await notices(), 1);

      for (const refused of [await write(path, "Changed"), await remove()]) {
        assert.deepEqual([refused.status, refused.json.error], [409, "already_submitted"]);
      }
      // Pressed twice: nothing changes and nobody is told again
      assert.equal((await submit(path)).json.note.createdAt, sent.json.note.createdAt);
      assert.equal(await notices(), 1);
    });

    it("still shows and locks a note sent before there were drafts", async () => {
      const bookingId = await weekly();
      await assign();
      await SessionNote.collection.insertOne({
        familyId,
        childId: oid(child.id),
        teacherId: oid(teacher.id),
        kind: "weekly",
        sessionId: oid(bookingId),
        date: yesterday(),
        text: "From before",
        reply: null,
        createdAt: new Date(),
      });
      assert.equal((await past()).json.sessions[0].note.text, "From before");
      const path = `bookings/${bookingId}/lessons/${yesterday()}/note`;
      assert.equal((await write(path, "Changed")).status, 409);
    });

    it("tells the parent once, and the notice is read with the note", async () => {
      const bookingId = await weekly({ subject: "quran" });
      await assign();
      const path = `bookings/${bookingId}/lessons/${yesterday()}/note`;
      const inbox = async (who = parent) => {
        const { json } = await api("/notifications", { token: who.token });
        return json.notifications.filter(({ type }) => type === "session_note");
      };
      const { note } = (await write(path, "Well read")).json;
      await write(path, "Very well read");
      await submit(path);
      await submit(path);

      const [notice, ...more] = await inbox();
      assert.equal(more.length, 0);
      assert.equal(notice.childId, child.id);
      assert.equal(notice.noteId, note.id);
      assert.equal(notice.subject, "quran");
      assert.equal(notice.read, false);
      assert.match(notice.title.en, new RegExp(`^${child.name}: new note from `));
      assert.equal(notice.details.en, "On the Short surahs session · reply there if you like.");
      assert.match(notice.details.ar, /Short surahs/);
      // The note itself stays on the session
      assert.doesNotMatch(JSON.stringify(notice), /well read/i);
      assert.equal((await inbox(teacher)).length, 0);

      const seen = { method: "PATCH", token: parent.token, body: { noteIds: [note.id] } };
      await api(`/children/${child.id}/session-notes/read`, seen);
      assert.equal((await inbox())[0].read, true);
    });

    it("tells nothing to a parent who turned teacher notes off", async () => {
      await User.updateOne(
        { _id: parent.userId },
        { $set: { "preferences.notifications.teacherNotes": false } },
      );
      await assign();
      const groupId = await group();
      const path = `group-sessions/${groupId}/children/${child.id}/note`;
      assert.equal((await write(path, "Joined in")).status, 200);
      assert.equal((await submit(path)).status, 200);
      assert.equal(await Notification.countDocuments({ userId: oid(parent.userId) }), 0);
      assert.equal((await past()).json.sessions[0].note.text, "Joined in");
    });

    it("is new until the parent has seen it", async () => {
      const bookingId = await weekly();
      await assign();
      const path = `bookings/${bookingId}/lessons/${yesterday()}/note`;
      const { note } = (await write(path, "Well read")).json;
      await submit(path);
      // The teacher is not told when the parent read it
      assert.equal("readAt" in note, false);
      const read = (noteIds, who = parent, c = child) =>
        api(`/children/${c.id}/session-notes/read`, {
          method: "PATCH",
          token: who.token,
          body: { noteIds },
        });
      const seen = async () => (await past()).json.sessions[0].note.readAt;
      assert.equal(await seen(), null);

      // Another family's child, and a child of the family who does not have this note
      const stranger = await registerParent();
      const other = await activeChild(stranger);
      const sibling = await activeChild(parent);
      assert.equal((await read([note.id], stranger)).status, 404);
      assert.equal((await read([note.id], stranger, other)).json.read, 0);
      assert.equal((await read([note.id], parent, sibling)).json.read, 0);
      assert.equal((await read([note.id], teacher)).status, 403);
      for (const ids of [[], ["soon"], [{ $ne: null }], note.id, Array(101).fill(note.id)]) {
        assert.equal((await read(ids)).status, 400, JSON.stringify(ids).slice(0, 40));
      }
      assert.equal(await seen(), null);

      const first = await read([note.id]);
      assert.equal(first.status, 200);
      assert.equal(first.json.read, 1);
      const at = await seen();
      assert.ok(at);
      // Seen again: the first time stays
      assert.equal((await read([note.id])).json.read, 0);
      assert.equal(await seen(), at);
    });

    it("has a new reply until the teacher reads it", async () => {
      const bookingId = await weekly();
      await Booking.collection.updateOne({ _id: oid(bookingId) }, { $set: { subject: "quran" } });
      await assign();
      const path = `bookings/${bookingId}/lessons/${yesterday()}/note`;
      const { note } = (await write(path, "Well read")).json;
      assert.equal(note.replyReadAt, null);
      await submit(path);
      const read = (id, who = teacher) =>
        api(`/teacher/session-notes/${id}/read`, { method: "PATCH", token: who.token });
      const listed = async () =>
        (await api("/teacher/lessons/past", { token: teacher.token })).json.lessons[0];

      // Nothing to read yet
      assert.equal((await read(note.id)).status, 409);
      await reply(note.id, "Thanks");
      assert.equal((await listed()).note.replyReadAt, null);
      assert.equal((await listed()).subject, "quran");

      assert.equal((await read(note.id, await makeStaff("teacher"))).status, 404);
      assert.equal((await read(note.id, parent)).status, 403);
      assert.equal((await read("soon")).status, 404);

      const first = await read(note.id);
      assert.equal(first.status, 200);
      assert.ok(first.json.note.replyReadAt);
      // Opened again: the first time stays
      assert.equal((await read(note.id)).json.note.replyReadAt, first.json.note.replyReadAt);
      assert.equal((await listed()).note.replyReadAt, first.json.note.replyReadAt);
      // The parent is not told when the teacher read it
      assert.equal("replyReadAt" in (await past()).json.sessions[0].note, false);

      await TeacherAssignment.deleteMany({});
      assert.equal((await read(note.id)).status, 404);
    });

    it("is not for a lesson that did not happen", async () => {
      const bookingId = await weekly();
      await assign();
      const on = (date) => write(`bookings/${bookingId}/lessons/${date}/note`, "Hello");
      assert.equal((await on(addDays(yesterday(), 7))).status, 409);
      assert.equal((await on(addDays(yesterday(), -1))).status, 409);
      assert.equal((await on("soon")).status, 404);
      assert.equal((await on(yesterday())).status, 200);
      const other = await makeStaff("teacher");
      const path = `bookings/${bookingId}/lessons/${yesterday()}/note`;
      assert.equal((await write(path, "Hello", other)).status, 404);
    });

    it("is written for one child of a group session", async () => {
      const groupId = await group();
      await assign();
      const path = `group-sessions/${groupId}/children/${child.id}/note`;
      assert.equal((await write(path, "Joined in")).status, 200);
      assert.equal((await past()).json.sessions[0].note, null);
      assert.equal((await submit(path)).status, 200);
      assert.equal((await past()).json.sessions[0].note.text, "Joined in");
      assert.equal(
        await Notification.countDocuments({ type: "session_note", childId: oid(child.id) }),
        1,
      );
      const coming = await group({ startsAt: new Date(Date.now() + HOUR) });
      const early = `group-sessions/${coming}/children/${child.id}/note`;
      assert.equal((await write(early, "Early")).status, 409);
    });
  });
});
