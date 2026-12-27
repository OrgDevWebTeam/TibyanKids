// The parent's Quran progress tab (SCR-P05, docs/contracts/quran-progress.md)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import "../../helpers/recordingsOn.js";
import {
  startTestApp,
  stopTestApp,
  api,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import AudioRecording from "../../../src/features/quran/models/AudioRecording.js";
import Child from "../../../src/features/children/models/Child.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranSession from "../../../src/features/quran/models/QuranSession.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import User from "../../../src/features/accounts/models/User.js";
import { makeSessionNotes } from "../../../src/features/teaching/services/sessionNotes.js";

const MINUTE = 60 * 1000;

describe("Quran progress", () => {
  let admin;
  let teacher;
  let parent;
  let child;
  let clock;

  before(async () => {
    await startTestApp();
    await TeacherNote.init();
    admin = await makeStaff("platform_admin");
  });
  after(stopTestApp);

  beforeEach(async () => {
    clock = Date.now() - 24 * 60 * MINUTE;
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: String(child._id) },
    });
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

  const read = (who = parent, c = child) =>
    api(`/children/${c._id}/quran-progress`, { token: who?.token });
  const progress = async () => (await read()).json.progress;
  const surah = async (number) => (await progress()).surahs.find((s) => s.surah === number);

  // One minute later each time, so the order is always clear
  async function recite(number, ayah, decision = "accepted", c = child) {
    clock += MINUTE;
    const createdAt = new Date(clock);
    const { insertedId } = await QuranAttempt.collection.insertOne({
      familyId: c.familyId,
      childId: c._id,
      clientAttemptId: randomUUID(),
      surah: number,
      ayah,
      level: "beginner",
      result: { decision, findings: [] },
      teacherDecision: null,
      createdAt,
    });
    // The app never keeps a correct try
    if (decision !== "accepted") await keep(insertedId, c);
    return { attemptId: insertedId, ayah, decision, at: createdAt };
  }
  // A recording that is kept: its file does not matter here
  const keep = (attemptId, c = child) =>
    AudioRecording.collection.insertOne({
      familyId: c.familyId,
      childId: c._id,
      attemptId,
      storageKey: randomUUID(),
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 60 * MINUTE),
    });
  async function session(number, currentAyah, status, tries = []) {
    clock += MINUTE;
    await QuranSession.collection.insertOne({
      familyId: child.familyId,
      childId: child._id,
      surah: number,
      status,
      currentAyah,
      startedAt: tries[0]?.at ?? new Date(clock),
      deadlineAt: new Date(clock + 10 * MINUTE),
      endedAt: status === "active" ? null : new Date(clock),
      tries,
      notesMadeAt: null,
      createdAt: new Date(clock),
    });
    await makeSessionNotes({ percent: 100 });
  }
  async function decide(attemptId, body) {
    const note = await TeacherNote.findOne({ attemptId, status: "open" });
    const res = await api(`/teacher/notes/${note._id}/decision`, {
      method: "POST",
      token: teacher.token,
      body,
    });
    assert.equal(res.status, 200, JSON.stringify(res.json));
  }

  it("is empty for a child who has not started", async () => {
    const res = await read();
    assert.equal(res.status, 200);
    const { current, surahsMemorized, waitingForTeacher, waiting, surahs, reviews } =
      res.json.progress;
    assert.deepEqual([current, surahsMemorized, waitingForTeacher, reviews], [null, 0, 0, []]);
    assert.deepEqual(waiting, []);
    assert.deepEqual(res.json.progress.practice, []);
    assert.deepEqual(surahs.map((s) => s.ayat).sort(), [3, 4, 5, 6, 7]);
    for (const s of surahs) {
      assert.deepEqual([s.status, s.percent, s.tries, s.memorizedAt], ["not_started", 0, 0, null]);
      assert.ok(s.name.en && s.name.ar);
    }
  });

  it("lists saved retries for the current ayah newest first with the shared remaining count", async () => {
    clock = Date.now() - 6 * MINUTE;
    const earlier = await recite(112, 1, "error");
    const accepted = await recite(112, 1);
    const first = await recite(112, 2, "error");
    const last = await recite(112, 2, "error");
    await session(112, 2, "active", [earlier, accepted, first, last]);
    await recite(112, 2, "error"); // not counted in this session

    const expected = [last, first].map(({ attemptId, at }) => ({
      attemptId: String(attemptId),
      ayah: 2,
      recordedAt: at.toISOString(),
      triesLeft: 1,
      hasRecording: true,
    }));
    assert.deepEqual((await progress()).practice, expected);
    const sibling = await activeChild(parent);
    assert.deepEqual((await read(parent, sibling)).json.progress.practice, []);
    const denied = await read(await registerParent());
    assert.equal(denied.status, 404);
    assert.equal(denied.json.progress, undefined);
  });

  it("counts unclear tries without creating an attempt and stops at the session limit", async () => {
    clock = Date.now() - 3 * MINUTE;
    const first = await recite(112, 1, "error");
    await session(112, 1, "active", [first]);
    assert.deepEqual(
      (await progress()).practice.map((p) => p.triesLeft),
      [2],
    );
    const unclear = () =>
      QuranSession.collection.updateOne(
        { childId: child._id },
        { $push: { unclearTries: { ayah: 1, clientAttemptId: randomUUID(), at: new Date() } } },
      );
    await unclear();
    assert.deepEqual(
      (await progress()).practice.map((p) => p.triesLeft),
      [1],
    );
    await unclear();
    assert.deepEqual((await progress()).practice, []);
  });

  it("excludes unlinked, teacher-decided and expired attempts", async () => {
    clock = Date.now() - 4 * MINUTE;
    const attempt = await recite(112, 1, "error");
    assert.deepEqual((await progress()).practice, []);
    await session(112, 1, "active", [attempt]);
    await QuranAttempt.collection.updateOne(
      { _id: attempt.attemptId },
      { $set: { teacherDecision: "accepted" } },
    );
    assert.deepEqual((await progress()).practice, []);
    await QuranAttempt.collection.updateOne(
      { _id: attempt.attemptId },
      { $set: { teacherDecision: null } },
    );
    await QuranSession.collection.updateOne(
      { childId: child._id },
      { $set: { deadlineAt: new Date(Date.now() - 1) } },
    );
    assert.deepEqual((await progress()).practice, []);
  });

  it("does not carry practice over from an ended session", async () => {
    clock = Date.now() - 3 * MINUTE;
    await session(112, 1, "incomplete", [await recite(112, 1, "error")]);
    assert.deepEqual((await progress()).practice, []);
  });

  it("shows the current surah and ayah, with the percent of the surah", async () => {
    const tries = [await recite(112, 1), await recite(112, 2, "error"), await recite(112, 2)];
    await session(112, 3, "active", tries);
    const { current, surahsMemorized } = await progress();
    assert.equal(surahsMemorized, 0);
    assert.ok(current.name.ar);
    delete current.name;
    assert.deepEqual(current, { surah: 112, ayah: 3, ayat: 4, ayatMemorized: 2, percent: 50 });
    const view = await surah(112);
    assert.deepEqual([view.status, view.tries], ["in_progress", 3]);
  });

  it("counts every ayah that was right, also after a mistake, but only a teacher says memorized", async () => {
    await recite(108, 1);
    await recite(108, 2);
    assert.equal((await surah(108)).percent, 66);
    await recite(108, 3);
    await recite(108, 3);
    await recite(108, 1, "error");
    const view = await surah(108);
    assert.deepEqual([view.status, view.percent, view.ayatMemorized], ["in_progress", 100, 3]);
    assert.equal(view.memorizedAt, null);
    assert.equal((await progress()).surahsMemorized, 0);
  });

  it("counts an uncertain ayah only after the teacher says it is right", async () => {
    const tries = [
      await recite(108, 1),
      await recite(108, 2, "uncertain"),
      await recite(108, 3, "uncertain"),
    ];
    await session(108, 3, "completed", tries);
    let now = await progress();
    // The accepted ayah is in the quality sample (100%), and is not waiting for the parent
    assert.equal(await TeacherNote.countDocuments({ childId: child._id, status: "open" }), 3);
    assert.equal(now.waitingForTeacher, 2);
    assert.equal(now.current.percent, 33);
    assert.equal((await surah(108)).waitingForTeacher, 2);

    await decide(tries[1].attemptId, { decision: "correct" });
    await decide(tries[2].attemptId, {
      decision: "needs_practice",
      errors: [{ wordIndex: 1, code: "ERR_TAJ_GHONNA_OMIT" }],
    });
    now = await progress();
    assert.equal(now.waitingForTeacher, 0);
    assert.equal(now.current.percent, 66);
    const [second, first] = now.reviews;
    assert.deepEqual([first.surah, first.ayah, first.decision], [108, 2, "correct"]);
    assert.deepEqual([second.ayah, second.decision], [3, "needs_practice"]);
    assert.deepEqual(second.errors, [{ wordIndex: 1, code: "ERR_TAJ_GHONNA_OMIT" }]);
    assert.ok(second.reviewedAt && second.name.en);
    assert.deepEqual(
      now.reviews.map((review) => review.voice),
      [null, null],
    );

    // The teacher wins over the AI, also for an ayah it accepted
    await decide(tries[0].attemptId, { decision: "needs_practice" });
    assert.equal((await progress()).current.percent, 33);
  });

  it("lists what waits for the teacher, the newest first, until it is decided", async () => {
    const tries = [
      await recite(108, 1),
      await recite(108, 2, "uncertain"),
      await recite(108, 3, "uncertain"),
    ];
    // What the AI suspects, and an ayah it never checked
    await QuranAttempt.collection.updateOne(
      { _id: tries[1].attemptId },
      {
        $set: {
          "result.findings": [{ wordIndex: 1, category: "tajweed", code: "ERR_TAJ_GHONNA_OMIT" }],
        },
      },
    );
    await QuranAttempt.collection.updateOne(
      { _id: tries[2].attemptId },
      { $set: { aiFailure: "timeout" } },
    );
    await session(108, 3, "completed", tries);

    const { waiting } = await progress();
    const item = ({ attemptId, ayah, at }, reason) => ({
      attemptId: String(attemptId),
      surah: 108,
      name: waiting[0].name,
      ayah,
      recordedAt: at.toISOString(),
      reason,
      status: "waiting",
      about: null,
      hasRecording: true,
    });
    assert.ok(waiting[0].name.ar && waiting[0].name.en);
    // Without the accepted ayah of the quality sample
    assert.deepEqual(waiting, [item(tries[2], "not_checked"), item(tries[1], "ai_unsure")]);
    assert.ok(!JSON.stringify(waiting).includes("ERR_"));

    await decide(tries[2].attemptId, { decision: "correct" });
    const now = await progress();
    assert.deepEqual(
      now.waiting.map((w) => w.ayah),
      [2],
    );
    assert.equal(now.waitingForTeacher, 1);

    // Its recording was deleted: the parent has nothing to hear, the teacher still has the note
    await AudioRecording.deleteOne({ attemptId: tries[1].attemptId });
    const without = await progress();
    assert.deepEqual([without.waiting, without.waitingForTeacher], [[], 0]);
    assert.ok(await TeacherNote.exists({ attemptId: tries[1].attemptId, status: "open" }));
  });

  it("lists at most 20 waiting recitations, and still counts them all", async () => {
    await TeacherNote.collection.insertMany(
      Array.from({ length: 22 }, (_, i) => ({
        familyId: child.familyId,
        childId: child._id,
        sessionId: new Child()._id,
        source: "uncertain_ayah",
        surah: 112,
        ayah: 1,
        attemptId: new Child()._id,
        status: "open",
        createdAt: new Date(Date.UTC(2026, 10, i + 1)),
      })),
    );
    for (const id of await TeacherNote.distinct("attemptId", { childId: child._id }))
      await keep(id);
    const { waiting, waitingForTeacher } = await progress();
    assert.deepEqual([waiting.length, waitingForTeacher], [20, 22]);
    assert.equal(waiting[0].recordedAt, "2026-11-22T00:00:00.000Z");
  });

  it("does not count a recording the teacher could not hear, but shows the review", async () => {
    const tries = [await recite(114, 1, "uncertain")];
    await session(114, 2, "incomplete", tries);
    await decide(tries[0].attemptId, { decision: "poor_audio" });
    const { reviews, waitingForTeacher } = await progress();
    assert.deepEqual([reviews[0].decision, waitingForTeacher], ["poor_audio", 0]);
    assert.equal((await surah(114)).tries, 0);
  });

  it("leaves out the note of a session that ran out of time", async () => {
    await session(112, 2, "incomplete", [await recite(112, 1, "error")]);
    const note = await TeacherNote.findOne({ childId: child._id, source: "incomplete_session" });
    assert.ok(note);
    await api(`/teacher/notes/${note._id}/decision`, {
      method: "POST",
      token: teacher.token,
      body: { decision: "noted" },
    });
    const { reviews, waitingForTeacher } = await progress();
    assert.deepEqual([reviews, waitingForTeacher], [[], 0]);
  });

  it("follows the newest: an attempt after the last session, then the next session", async () => {
    await session(112, 2, "incomplete", [await recite(112, 1)]);
    const place = async () => {
      const { current } = await progress();
      return [current.surah, current.ayah];
    };
    assert.deepEqual(await place(), [112, 2]);
    await recite(113, 1);
    assert.deepEqual(await place(), [113, 2]);
    await recite(113, 2, "error");
    assert.deepEqual(await place(), [113, 2]);
    await recite(113, 5);
    assert.deepEqual(await place(), [113, 5]); // the last ayah
    await session(1, 1, "active");
    assert.deepEqual(await place(), [1, 1]);
  });

  it("gives at most 20 reviews, newest first", async () => {
    const day = (n) => new Date(Date.UTC(2026, 10, n));
    await TeacherNote.collection.insertMany(
      Array.from({ length: 22 }, (_, i) => ({
        familyId: child.familyId,
        childId: child._id,
        sessionId: new Child()._id,
        source: "uncertain_ayah",
        surah: 112,
        ayah: 1,
        attemptId: new Child()._id,
        status: "closed",
        decision: "correct",
        errors: [],
        decidedAt: day(i + 1),
      })),
    );
    const { reviews } = await progress();
    assert.equal(reviews.length, 20);
    assert.equal(reviews[0].reviewedAt, day(22).toISOString());
  });

  it("is only for the child's own parent, and never mixes children", async () => {
    const other = await registerParent();
    const sibling = await activeChild(parent);
    await recite(112, 1, "accepted", sibling);
    assert.equal((await progress()).current, null);
    assert.equal((await read(other)).status, 404);
    assert.equal((await read(teacher)).status, 403);
    assert.equal((await read(admin)).status, 403);
    assert.equal((await read(null)).status, 401);
    assert.equal((await api("/children/nope/quran-progress", { token: parent.token })).status, 400);
  });

  it("never mixes the waiting list or comments with a sibling or another family", async () => {
    const tries = [await recite(108, 1, "uncertain"), await recite(108, 2, "uncertain")];
    await session(108, 2, "completed", tries);
    await decide(tries[0].attemptId, { decision: "correct", comment: "Private words" });

    const sibling = await activeChild(parent);
    const other = await registerParent();
    const otherChild = await activeChild(other);
    for (const [who, c] of [
      [parent, sibling],
      [other, otherChild],
    ]) {
      const { waiting, waitingForTeacher, reviews } = (await read(who, c)).json.progress;
      assert.deepEqual([waiting, waitingForTeacher, reviews], [[], 0, []]);
    }
    const refused = await read(other);
    assert.equal(refused.status, 404);
    assert.ok(!JSON.stringify(refused.json).includes("Private words"));

    const { waiting, reviews } = await progress();
    assert.deepEqual([waiting.length, reviews[0].comment], [1, "Private words"]);
  });

  it("shows who reviewed and what they wrote, but not their email", async () => {
    await User.updateOne({ _id: teacher.id }, { name: "Teacher Maryam" });
    const tries = [await recite(108, 1, "uncertain"), await recite(108, 2, "uncertain")];
    await session(108, 2, "completed", tries);
    await decide(tries[0].attemptId, { decision: "correct" });
    await decide(tries[1].attemptId, {
      decision: "needs_practice",
      comment: "Great effort. Repeat the second word slowly.",
    });

    const { reviews } = await progress();
    const maryam = { id: teacher.id, name: "Teacher Maryam" };
    assert.deepEqual(
      reviews.map((r) => [r.ayah, r.comment, r.teacher]),
      [
        [2, "Great effort. Repeat the second word slowly.", maryam],
        [1, null, maryam],
      ],
    );
    const { email } = await User.findById(teacher.id).lean();
    assert.ok(!JSON.stringify(reviews).includes(email));
  });

  it("keeps the review of a teacher whose account no longer exists", async () => {
    const tries = [await recite(108, 1, "uncertain")];
    await session(108, 2, "completed", tries);
    await decide(tries[0].attemptId, { decision: "correct", comment: "Well done" });
    // A review from before comments existed has no such field
    await TeacherNote.collection.updateMany({ childId: child._id }, { $unset: { comment: 1 } });
    await User.deleteOne({ _id: teacher.id });

    const [review] = (await progress()).reviews;
    assert.deepEqual([review.decision, review.comment, review.teacher], ["correct", null, null]);
  });

  it("gives no ids of sessions or notes: only the attempts and the teacher", async () => {
    const tries = [await recite(108, 1, "uncertain"), await recite(108, 2, "uncertain")];
    await session(108, 3, "incomplete", tries);
    await decide(tries[0].attemptId, { decision: "correct" });
    const { reviewer, ...rest } = await progress();
    assert.equal(reviewer.id, teacher.id);
    const ids = JSON.stringify(rest).match(/[0-9a-f]{24}/g);
    assert.deepEqual(ids.sort(), [...tries.map((t) => String(t.attemptId)), teacher.id].sort());
  });
});
