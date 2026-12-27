// Session notes, teacher decisions and the review sample (BE-10)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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
import Child from "../../../src/features/children/models/Child.js";
import Notification from "../../../src/features/accounts/models/Notification.js";
import LearnerProfile from "../../../src/features/progress/models/LearnerProfile.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranSession from "../../../src/features/quran/models/QuranSession.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import { makeSessionNotes } from "../../../src/features/teaching/services/sessionNotes.js";

describe("teacher notes (BE-10)", () => {
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;

  before(async () => {
    await startTestApp();
    await TeacherNote.init();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    for (const Model of [
      TeacherNote,
      QuranSession,
      QuranAttempt,
      TeacherAssignment,
      LearnerProfile,
    ]) {
      await Model.deleteMany({});
    }
    await AuditEvent.collection.deleteMany({});
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    await assign(teacher, child);
  });

  async function activeChild(owner) {
    const made = await createChild(owner.token);
    await api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: made.id, status: "granted", policyVersion: "v1" },
    });
    return Child.findById(made.id);
  }
  const assign = (who, c) =>
    api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: String(c._id) },
    });

  // A saved attempt and an ended session with these tries, written directly
  async function endedSession(tries, { status = "completed", currentAyah = 4, c = child } = {}) {
    const saved = [];
    for (const [ayah, decision, findings = []] of tries) {
      const { insertedId } = await QuranAttempt.collection.insertOne({
        familyId: c.familyId,
        childId: c._id,
        clientAttemptId: randomUUID(),
        surah: 112,
        ayah,
        level: "beginner",
        result: { decision, findings },
        createdAt: new Date(),
      });
      saved.push({ attemptId: insertedId, ayah, decision, at: new Date() });
    }
    const { insertedId } = await QuranSession.collection.insertOne({
      familyId: c.familyId,
      childId: c._id,
      surah: 112,
      status,
      currentAyah,
      startedAt: new Date(),
      deadlineAt: new Date(),
      endedAt: new Date(),
      tries: saved,
      notesMadeAt: null,
    });
    return { sessionId: insertedId, attempts: saved.map((s) => s.attemptId) };
  }

  const notes = (who = teacher, status = "open") =>
    api(`/teacher/notes?status=${status}`, { token: who.token });
  const decide = (id, decision, who = teacher) =>
    api(`/teacher/notes/${id}/decision`, { method: "POST", token: who.token, body: { decision } });

  it("the job makes each ended session's notes once", async () => {
    await endedSession([
      [1, "accepted"],
      [2, "uncertain"],
      [3, "accepted"],
    ]);
    await endedSession([[1, "error"]], { status: "incomplete", currentAyah: 1 });
    // An active session gets no notes yet, even with an uncertain ayah
    const { insertedId: activeId } = await QuranSession.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      surah: 113,
      status: "active",
      currentAyah: 1,
      startedAt: new Date(),
      deadlineAt: new Date(Date.now() + 600000),
      tries: [
        {
          attemptId: new mongoose.Types.ObjectId(),
          ayah: 1,
          decision: "uncertain",
          at: new Date(),
        },
      ],
      notesMadeAt: null,
    });

    assert.equal(await makeSessionNotes({ percent: 0 }), 2);
    assert.equal(await QuranSession.countDocuments({ notesMadeAt: null }), 1);
    assert.equal((await QuranSession.findById(activeId)).notesMadeAt, null);
    assert.equal(await makeSessionNotes({ percent: 0 }), 0);
    const made = await TeacherNote.find({}).sort({ source: 1 }).lean();
    assert.deepEqual(
      made.map((n) => [n.source, n.ayah]),
      [
        ["incomplete_session", 1],
        ["uncertain_ayah", 2],
      ],
    );
  });

  it("the review sample sends accepted ayat too", async () => {
    await endedSession([
      [1, "accepted"],
      [2, "accepted"],
    ]);
    assert.equal(await makeSessionNotes({ percent: 100 }), 2);
    assert.ok((await TeacherNote.find({}).lean()).every((n) => n.source === "review_sample"));
  });

  it("the teacher reads the open notes of their children, with codes only", async () => {
    const finding = { wordIndex: 2, category: "tajweed", code: "ERR_TAJ_GHUNNAH", confidence: 0.5 };
    await endedSession([[2, "uncertain", [finding]]]);
    await makeSessionNotes({ percent: 0 });

    const list = await notes();
    assert.equal(list.status, 200);
    assert.equal(list.json.notes.length, 1);
    const [note] = list.json.notes;
    assert.equal(note.source, "uncertain_ayah");
    assert.deepEqual(note.decisions, ["correct", "needs_practice", "poor_audio"]);
    assert.equal(note.child.dateOfBirth, undefined);

    const one = await api(`/teacher/notes/${note.id}`, { token: teacher.token });
    assert.deepEqual(one.json.note.findings, [finding]);
    assert.equal(one.json.note.aiChecked, true);
    assert.deepEqual(one.json.note.earlierAttempts, []);
  });

  it("shows the last five tries of the same ayah before this one, the teacher's word first", async () => {
    const finding = { wordIndex: 2, category: "tajweed", code: "ERR_TAJ_GHUNNAH", confidence: 0.9 };
    const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000);
    const tried = (minutes, more = {}) =>
      QuranAttempt.collection.insertOne({
        familyId: child.familyId,
        childId: child._id,
        clientAttemptId: randomUUID(),
        surah: 112,
        ayah: 2,
        level: "beginner",
        result: { decision: "error", findings: [finding] },
        createdAt: minutesAgo(minutes),
        ...more,
      });
    for (const minutes of [60, 50, 40]) await tried(minutes);
    await tried(30, {
      teacherDecision: "error",
      teacherFindings: [{ wordIndex: 1, category: "pronunciation", code: "ERR_WORD_WRONG" }],
    });
    await tried(20, { aiFailure: "timeout", result: { decision: "uncertain", findings: [] } });
    await tried(10);
    // Not this ayah, not this child, and after the one being reviewed
    await tried(5, { ayah: 3 });
    await tried(5, { surah: 113 });
    await tried(5, { childId: new mongoose.Types.ObjectId() });
    await endedSession([[2, "uncertain", [finding]]]);
    await tried(-5);
    await makeSessionNotes({ percent: 0 });

    const [note] = (await notes()).json.notes;
    const { earlierAttempts } = (await api(`/teacher/notes/${note.id}`, { token: teacher.token }))
      .json.note;
    assert.deepEqual(
      earlierAttempts.map(({ decision, decidedBy }) => [decision, decidedBy]),
      [
        ["error", "ai"],
        ["uncertain", null],
        ["error", "teacher"],
        ["error", "ai"],
        ["error", "ai"],
      ],
    );
    assert.deepEqual(earlierAttempts[2].findings, [
      { wordIndex: 1, category: "pronunciation", code: "ERR_WORD_WRONG" },
    ]);
    assert.deepEqual(Object.keys(earlierAttempts[0]).sort(), [
      "at",
      "decidedBy",
      "decision",
      "findings",
    ]);
  });

  it("says when the AI did not check the recitation, and has no tries for a session without one", async () => {
    const { attempts } = await endedSession([[2, "uncertain"]], {
      status: "incomplete",
      currentAyah: 3,
    });
    await QuranAttempt.collection.updateOne(
      { _id: attempts[0] },
      { $set: { aiFailure: "timeout" } },
    );
    await makeSessionNotes({ percent: 0 });
    const list = (await notes()).json.notes;
    const open = async (source) => {
      const { id } = list.find((note) => note.source === source);
      return (await api(`/teacher/notes/${id}`, { token: teacher.token })).json.note;
    };
    assert.equal((await open("uncertain_ayah")).aiChecked, false);
    const incomplete = await open("incomplete_session");
    assert.equal(incomplete.aiChecked, null);
    assert.deepEqual(incomplete.earlierAttempts, []);
  });

  it("the teacher can write a comment with the decision, once, and it is copied nowhere else", async () => {
    await endedSession([
      [1, "uncertain"],
      [2, "uncertain"],
      [3, "uncertain"],
    ]);
    await makeSessionNotes({ percent: 0 });
    const [first, second, third] = (await notes()).json.notes;
    const send = (id, body, who = teacher) =>
      api(`/teacher/notes/${id}/decision`, { method: "POST", token: who.token, body });

    // Refused: nothing is saved, and the note stays open
    const tooLong = { decision: "correct", comment: "x".repeat(501) };
    assert.equal((await send(first.id, tooLong)).status, 400);
    assert.equal((await send(first.id, { decision: "correct", comment: 5 })).status, 400);
    const body = { decision: "needs_practice", comment: "  Private words for the parent  " };
    assert.equal((await send(first.id, body, otherTeacher)).status, 404);
    assert.equal((await send(first.id, body, parent)).status, 403);
    assert.equal((await notes()).json.notes.length, 3);

    const res = await send(first.id, body);
    assert.equal(res.status, 200);
    assert.equal(res.json.note.comment, "Private words for the parent");
    // It cannot be changed afterwards
    assert.equal((await send(first.id, { ...body, comment: "Other words" })).status, 409);
    const read = await api(`/teacher/notes/${first.id}`, { token: teacher.token });
    assert.equal(read.json.note.comment, "Private words for the parent");

    // Left out, or an empty box
    assert.equal((await send(second.id, { decision: "correct" })).json.note.comment, null);
    const empty = await send(third.id, { decision: "correct", comment: "  " });
    assert.equal(empty.json.note.comment, null);

    const events = await AuditEvent.find({}).lean();
    assert.ok(events.some((event) => event.action === "note.decided"));
    assert.ok(!JSON.stringify(events).includes("Private words"));
    assert.ok(!JSON.stringify(await Notification.find({}).lean()).includes("Private words"));
    assert.ok(!JSON.stringify(await QuranAttempt.find({}).lean()).includes("Private words"));
  });

  it("takes a comment of exactly 500 letters, in Arabic too", async () => {
    await endedSession([[1, "uncertain"]]);
    await makeSessionNotes({ percent: 0 });
    const [note] = (await notes()).json.notes;
    const comment = "ق".repeat(500);
    const res = await api(`/teacher/notes/${note.id}/decision`, {
      method: "POST",
      token: teacher.token,
      body: { decision: "poor_audio", comment },
    });
    assert.equal(res.status, 200);
    assert.equal((await TeacherNote.findById(note.id)).comment, comment);
  });

  it("takes the answer of the teacher who reviews the child only, also at the same moment", async () => {
    await assign(otherTeacher, child);
    await endedSession([[1, "uncertain"]]);
    await makeSessionNotes({ percent: 0 });
    const [note] = (await notes()).json.notes;
    const answers = await Promise.all(
      [teacher, otherTeacher].map((who) =>
        api(`/teacher/notes/${note.id}/decision`, {
          method: "POST",
          token: who.token,
          body: { decision: "correct", comment: `From ${who.id}` },
        }),
      ),
    );
    const [reviewer, other] = answers.map((res) => res.status);
    assert.equal(reviewer, 200);
    // 409 when they came just after: every teacher of the child can read a closed note
    assert.ok([404, 409].includes(other), String(other));
    assert.equal((await TeacherNote.findById(note.id)).comment, `From ${teacher.id}`);
  });

  it("a teacher who no longer has the child can neither read nor write a comment", async () => {
    await endedSession([
      [1, "uncertain"],
      [2, "uncertain"],
    ]);
    await makeSessionNotes({ percent: 0 });
    const [first, second] = (await notes()).json.notes;
    const send = (id) =>
      api(`/teacher/notes/${id}/decision`, {
        method: "POST",
        token: teacher.token,
        body: { decision: "correct", comment: "Well done" },
      });
    assert.equal((await send(first.id)).status, 200);

    await TeacherAssignment.updateMany(
      { teacherId: teacher.id },
      { status: "ended", endedAt: new Date() },
    );
    assert.equal((await send(second.id)).status, 404);
    const read = await api(`/teacher/notes/${first.id}`, { token: teacher.token });
    assert.equal(read.status, 404);
    assert.equal((await TeacherNote.findById(second.id)).comment, null);
  });

  it("a session that ran out of time takes no comment, because the parent never sees it", async () => {
    await endedSession([], { status: "incomplete", currentAyah: 1 });
    await makeSessionNotes({ percent: 0 });
    const [note] = (await notes()).json.notes;
    const res = await api(`/teacher/notes/${note.id}/decision`, {
      method: "POST",
      token: teacher.token,
      body: { decision: "noted", comment: "Hello" },
    });
    assert.equal(res.status, 400);
    assert.equal((await decide(note.id, "noted")).status, 200);
  });

  it("deciding closes the note once, is audited, and overrides the model", async () => {
    const finding = { wordIndex: 3, category: "memorization", code: "ERR_MEM_OMISSION" };
    const { attempts } = await endedSession([[2, "uncertain", [finding]]]);
    await makeSessionNotes({ percent: 0 });
    const [note] = (await notes()).json.notes;

    assert.equal((await decide(note.id, "noted")).status, 400);
    const res = await decide(note.id, "needs_practice");
    assert.equal(res.status, 200);
    assert.equal(res.json.note.status, "closed");
    assert.equal((await decide(note.id, "correct")).status, 409);

    const attempt = await QuranAttempt.findById(attempts[0]).lean();
    assert.equal(attempt.teacherDecision, "error");
    assert.equal(attempt.result.decision, "uncertain"); // the model's result is kept as it was
    const profile = await LearnerProfile.findOne({ childId: child._id }).lean();
    assert.equal(profile.lastAyah.decision, "error");
    assert.equal(profile.ayat[0].errors, 1);

    const events = await AuditEvent.find({ action: "note.decided" }).lean();
    assert.equal(events.length, 1);
    assert.equal(String(events[0].actorId), teacher.id);

    assert.equal((await notes()).json.notes.length, 0);
    assert.equal((await notes(teacher, "closed")).json.notes.length, 1);
  });

  it("a teacher's correct makes an uncertain ayah accepted", async () => {
    const { attempts } = await endedSession([[1, "uncertain"]]);
    await makeSessionNotes({ percent: 0 });
    const [note] = (await notes()).json.notes;
    await decide(note.id, "correct");
    assert.equal((await QuranAttempt.findById(attempts[0])).teacherDecision, "accepted");
    const profile = await LearnerProfile.findOne({ childId: child._id }).lean();
    assert.equal(profile.ayat[0].accepted, 1);
  });

  it("a session that ran out of time is only noted", async () => {
    await endedSession([[1, "error"]], { status: "incomplete", currentAyah: 1 });
    await makeSessionNotes({ percent: 0 });
    const [note] = (await notes()).json.notes;
    assert.equal((await decide(note.id, "correct")).status, 400);
    assert.equal((await decide(note.id, "noted")).status, 200);
  });

  it("only the child's teachers, and only while assigned (security gate 2)", async () => {
    await endedSession([[1, "uncertain"]]);
    await makeSessionNotes({ percent: 0 });
    const noteId = String((await TeacherNote.findOne())._id);

    assert.equal((await notes(otherTeacher)).json.notes.length, 0);
    assert.equal(
      (await api(`/teacher/notes/${noteId}`, { token: otherTeacher.token })).status,
      404,
    );
    assert.equal((await decide(noteId, "correct", otherTeacher)).status, 404);
    assert.equal((await AuditEvent.countDocuments({ action: "access.denied" })) > 0, true);
    assert.equal((await notes(parent)).status, 403);
    assert.equal((await api("/teacher/notes/not-an-id", { token: teacher.token })).status, 404);
    assert.equal((await notes(teacher, "x")).status, 400);
    assert.equal(
      (await api("/teacher/notes?status[$ne]=open", { token: teacher.token })).status,
      400,
    );

    // After the assignment ends, the notes are gone for that teacher
    const assignment = await TeacherAssignment.findOne({ teacherId: teacher.id });
    await api(`/admin/teacher-assignments/${assignment._id}/end`, {
      method: "PATCH",
      token: admin.token,
    });
    assert.equal((await notes()).json.notes.length, 0);
    assert.equal((await decide(noteId, "correct")).status, 404);
    assert.equal((await TeacherNote.findById(noteId)).status, "open");
  });

  it("an unknown note is 404", async () => {
    const id = String(new mongoose.Types.ObjectId());
    assert.equal((await decide(id, "correct")).status, 404);
  });
});
