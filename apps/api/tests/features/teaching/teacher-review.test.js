// The teacher review screen (SCR-T02, FR-QUR-006, API-009): labels, named mistakes, the queue
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import Child from "../../../src/features/children/models/Child.js";
import LearnerProfile from "../../../src/features/progress/models/LearnerProfile.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranSession from "../../../src/features/quran/models/QuranSession.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import { makeSessionNotes } from "../../../src/features/teaching/services/sessionNotes.js";

describe("teacher review (SCR-T02)", () => {
  let admin;
  let teacher;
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
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    await assign(child);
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
  const assign = (c) =>
    api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: String(c._id) },
    });

  // Ended sessions with uncertain ayat, and their notes made by the job
  async function uncertainAyat(ayat, { c = child, status = "completed" } = {}) {
    const tries = [];
    for (const ayah of ayat) {
      const { insertedId } = await QuranAttempt.collection.insertOne({
        familyId: c.familyId,
        childId: c._id,
        clientAttemptId: randomUUID(),
        surah: 112,
        ayah,
        level: "beginner",
        result: { decision: "uncertain", findings: [] },
        createdAt: new Date(),
      });
      tries.push({ attemptId: insertedId, ayah, decision: "uncertain", at: new Date() });
    }
    await QuranSession.collection.insertOne({
      familyId: c.familyId,
      childId: c._id,
      surah: 112,
      status,
      // Past the unsure ayat: an unsure try goes to the teacher once the child moved on from it
      currentAyah: Math.max(...ayat) + 1,
      startedAt: new Date(),
      deadlineAt: new Date(),
      tries,
      notesMadeAt: null,
    });
    await makeSessionNotes({ percent: 0 });
    return tries.map((t) => t.attemptId);
  }

  const queue = (query = "") => api(`/teacher/notes${query}`, { token: teacher.token });
  const decide = (id, body) =>
    api(`/teacher/notes/${id}/decision`, { method: "POST", token: teacher.token, body });
  const openNoteFor = async (attemptId) =>
    String((await TeacherNote.findOne({ attemptId, status: "open" }))._id);
  const profile = () => LearnerProfile.findOne({ childId: child._id }).lean();

  it("poor_audio: not the child's error, the attempt does not count", async () => {
    const [first, second] = await uncertainAyat([1, 2]);
    await decide(await openNoteFor(first), { decision: "needs_practice" });
    const res = await decide(await openNoteFor(second), { decision: "poor_audio" });
    assert.equal(res.status, 200);

    assert.equal((await QuranAttempt.findById(second)).teacherDecision, "poor_audio");
    const after = await profile();
    // Only ayah 1 is in the profile, and the last ayah is not the unjudged one
    assert.deepEqual(
      after.ayat.map((a) => a.ayah),
      [1],
    );
    assert.equal(after.lastAyah.ayah, 1);
    assert.equal(after.attemptCount, 2);
  });

  it("needs_practice names the mistakes, which replace the model's in the profile", async () => {
    // Two sessions, each with ayah 2 uncertain
    const attempts = [...(await uncertainAyat([2])), ...(await uncertainAyat([2]))];
    for (const attemptId of attempts) {
      const res = await decide(await openNoteFor(attemptId), {
        decision: "needs_practice",
        errors: [
          { wordIndex: 3, code: "ERR_TAJ_GHONNA_OMIT" },
          { wordIndex: 3, code: "ERR_TAJ_GHONNA_OMIT" }, // the same twice counts once
        ],
      });
      assert.equal(res.status, 200);
      assert.deepEqual(res.json.note.errors, [{ wordIndex: 3, code: "ERR_TAJ_GHONNA_OMIT" }]);
    }
    const stored = await QuranAttempt.findById(attempts[0]).lean();
    assert.deepEqual(stored.teacherFindings, [
      { wordIndex: 3, code: "ERR_TAJ_GHONNA_OMIT", category: "tajweed" },
    ]);
    // Twice on the same word: a repeated mistake, so the planner reviews it
    const { repeatedErrors } = await profile();
    assert.deepEqual(
      repeatedErrors.map(({ ayah, wordIndex, code, count }) => [ayah, wordIndex, code, count]),
      [[2, 3, "ERR_TAJ_GHONNA_OMIT", 2]],
    );
  });

  it("refuses mistakes with another label, technical codes and bad input", async () => {
    const [attemptId] = await uncertainAyat([1]);
    const id = await openNoteFor(attemptId);
    const error = [{ wordIndex: 1, code: "ERR_MEM_OMISSION" }];
    assert.equal((await decide(id, { decision: "correct", errors: error })).status, 400);
    assert.equal((await decide(id, { decision: "poor_audio", errors: error })).status, 400);
    const technical = [{ wordIndex: 1, code: "ERR_TECH_MODELS_DISAGREE" }];
    assert.equal((await decide(id, { decision: "needs_practice", errors: technical })).status, 400);
    assert.equal(
      (
        await decide(id, {
          decision: "needs_practice",
          errors: [{ wordIndex: 0, code: "ERR_MEM_OMISSION" }],
        })
      ).status,
      400,
    );
    assert.equal((await decide(id, { decision: "needs_practice", note: "free text" })).status, 400);
    // Still open after all the refusals
    assert.equal((await TeacherNote.findById(id)).status, "open");
  });

  it("the queue filters by kind and child, and counts the open notes of each kind", async () => {
    await uncertainAyat([1, 2]);
    await uncertainAyat([1], { status: "incomplete" });
    const second = await activeChild(parent);
    await assign(second);
    await uncertainAyat([3], { c: second });

    const all = await queue();
    assert.equal(all.json.notes.length, 5);
    assert.deepEqual(all.json.open, { uncertain_ayah: 4, incomplete_session: 1 });

    const onlyIncomplete = await queue("?source=incomplete_session");
    assert.deepEqual(
      onlyIncomplete.json.notes.map((n) => n.source),
      ["incomplete_session"],
    );

    // Several kinds at once, with commas
    const waiting = await queue("?source=uncertain_ayah,incomplete_session");
    assert.equal(waiting.json.notes.length, 5);
    assert.equal((await queue("?source=uncertain_ayah,x")).status, 400);

    const one = await queue(`?childId=${second._id}`);
    assert.deepEqual(
      one.json.notes.map((n) => n.ayah),
      [3],
    );
    // Another family's child gives nothing, not an error
    const stranger = await activeChild(await registerParent());
    await uncertainAyat([4], { c: stranger });
    assert.equal((await queue(`?childId=${stranger._id}`)).json.notes.length, 0);
    assert.equal((await queue("?source=x")).status, 400);
    assert.equal((await queue("?childId[$ne]=x")).status, 400);
  });

  it("no recording link while teacher listening is off", async () => {
    const [attemptId] = await uncertainAyat([1]);
    const res = await api(`/teacher/notes/${await openNoteFor(attemptId)}/recording-link`, {
      method: "POST",
      token: teacher.token,
    });
    assert.equal(res.status, 404);
  });
});
