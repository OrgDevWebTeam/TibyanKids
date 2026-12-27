// The Quran session rules (BE-02), as pure functions
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  afterAttempt,
  attemptProblem,
  ayatInSurah,
  deadlineFrom,
  isTimeUp,
  needsTeacherCheck,
  RETRY_LIMIT,
  startingAyah,
  AWAY_MINUTES,
  teacherAyat,
  UNCLEAR,
  unclearTryCounts,
} from "../../../src/features/quran/services/sessionRules.js";

const START = new Date("2026-12-02T10:00:00Z");
const minutes = (n) => new Date(START.getTime() + n * 60 * 1000);
const session = (fields = {}) => ({
  childId: "c1",
  surah: 112,
  status: "active",
  currentAyah: 2,
  startedAt: START,
  deadlineAt: deadlineFrom(START),
  tries: [],
  ...fields,
});
const attempt = (fields = {}) => ({
  _id: "a1",
  childId: "c1",
  surah: 112,
  ayah: 2,
  createdAt: minutes(1),
  ...fields,
});

describe("the Quran session rules (BE-02)", () => {
  it("waits 10 minutes for a child who went away", () => {
    assert.equal(AWAY_MINUTES, 10);
    assert.ok(!isTimeUp(session(), minutes(9.9)));
    assert.ok(isTimeUp(session(), minutes(10)));
  });

  it("moves on after accepted, and stays after an error or an unsure try", () => {
    assert.deepEqual(afterAttempt(session(), "accepted"), { status: "active", currentAyah: 3 });
    assert.deepEqual(afterAttempt(session(), "error"), { status: "active", currentAyah: 2 });
    // The model listened and was not sure: the child reads it once more
    assert.deepEqual(afterAttempt(session(), "uncertain"), { status: "active", currentAyah: 2 });
  });

  it("moves on when the AI failed: nothing listened, so reading again would not help", () => {
    assert.deepEqual(afterAttempt(session(), "uncertain", true), {
      status: "active",
      currentAyah: 3,
    });
  });

  it("is completed after the last ayah moves on, and not after an error or unsure try on it", () => {
    const last = session({ currentAyah: ayatInSurah(112) });
    assert.equal(afterAttempt(last, "accepted").status, "completed");
    assert.equal(afterAttempt(last, "uncertain", true).status, "completed");
    assert.equal(afterAttempt(last, "uncertain").status, "active");
    assert.equal(afterAttempt(last, "error").status, "active");
  });

  it("moves on after the third wrong try of the same ayah in the session", () => {
    assert.equal(RETRY_LIMIT, 3);
    const wrong = (ayah) => ({ ayah, decision: "error" });
    const twice = session({ tries: [wrong(2), wrong(2)] });
    assert.deepEqual(afterAttempt(twice, "error"), { status: "active", currentAyah: 3 });
    // Wrong tries of another ayah, and tries the AI failed on, do not count
    const failed = { ayah: 2, decision: "uncertain", aiFailed: true };
    const others = session({ tries: [wrong(1), wrong(1), failed] });
    assert.deepEqual(afterAttempt(others, "error"), { status: "active", currentAyah: 2 });
    // The last ayah: the session is completed
    const last = session({ currentAyah: ayatInSurah(112), tries: [wrong(4), wrong(4)] });
    assert.equal(afterAttempt(last, "error").status, "completed");
  });

  it("counts wrong, unsure and unclear tries toward the same limit", () => {
    const unclear = (ayah) => ({ ayah, reason: "too_quiet", clientAttemptId: `r${ayah}` });
    // Not a move on by itself
    assert.deepEqual(afterAttempt(session(), UNCLEAR), { status: "active", currentAyah: 2 });
    // One unsure and one unclear: the third try of any kind moves on
    const mixed = session({
      tries: [{ ayah: 2, decision: "uncertain" }],
      unclearTries: [unclear(2)],
    });
    assert.deepEqual(afterAttempt(mixed, UNCLEAR), { status: "active", currentAyah: 3 });
    assert.deepEqual(afterAttempt(mixed, "error"), { status: "active", currentAyah: 3 });
    assert.deepEqual(afterAttempt(mixed, "uncertain"), { status: "active", currentAyah: 3 });
    // Unclear tries of another ayah do not count
    const other = session({ unclearTries: [unclear(1), unclear(1)] });
    assert.deepEqual(afterAttempt(other, UNCLEAR), { status: "active", currentAyah: 2 });
  });

  it("gives the teacher an ayah by its last try with a recording, once the child moved on", () => {
    const t = (ayah, decision, aiFailed = false) => ({ ayah, decision, aiFailed });
    const unclear = (ayah) => ({ ayah, reason: "too_noisy", clientAttemptId: "x" });
    const ended = session({
      status: "completed",
      currentAyah: 4,
      tries: [
        // 1: wrong, unsure, wrong: the last one with a recording was wrong
        t(1, "error"),
        t(1, "uncertain"),
        t(1, "error"),
        // 2: wrong, unclear, unsure: the last one was unsure
        t(2, "error"),
        t(2, "uncertain"),
        // 3: the AI failed, so the child moved on at once
        t(3, "uncertain", true),
        // 4: two unsure tries, then right: nothing for the teacher
        t(4, "uncertain"),
        t(4, "uncertain"),
        t(4, "accepted"),
      ],
      unclearTries: [unclear(2), unclear(5), unclear(5), unclear(5)],
    });
    assert.deepEqual(teacherAyat(ended), {
      uncertain: [2, 3],
      retryLimit: [1],
      unclearAudio: [5],
    });
  });

  it("gives the teacher an accepted ayah the AI marked a finding of for the teacher", () => {
    const flagged = { ayah: 1, decision: "accepted", teacherCheck: true };
    const plain = { ayah: 2, decision: "accepted", teacherCheck: false };
    const s = session({ currentAyah: 3, tries: [flagged, plain] });
    assert.deepEqual(teacherAyat(s), { uncertain: [1], retryLimit: [], unclearAudio: [] });
    // It moved on, so it is not one of the tries
    assert.deepEqual(afterAttempt(session(), "accepted"), { status: "active", currentAyah: 3 });
  });

  it("knows an accepted result that asks the teacher to listen", () => {
    const forTeacher = { messageKey: "FEEDBACK_TEACHER_REVIEW" };
    const forChild = { messageKey: "FEEDBACK_MADD_REMINDER" };
    assert.ok(needsTeacherCheck({ decision: "accepted", findings: [forChild, forTeacher] }));
    assert.ok(!needsTeacherCheck({ decision: "accepted", findings: [forChild] }));
    assert.ok(!needsTeacherCheck({ decision: "accepted" }));
    assert.ok(!needsTeacherCheck({ decision: "uncertain", findings: [forTeacher] }));
  });

  it("gives the teacher nothing for the ayah the child is still trying", () => {
    const trying = session({ tries: [{ ayah: 2, decision: "uncertain" }] });
    assert.deepEqual(teacherAyat(trying), { uncertain: [], retryLimit: [], unclearAudio: [] });
    // Time ran out while reading it again: the incomplete_session note covers it
    const outOfTime = session({ status: "incomplete", tries: [{ ayah: 2, decision: "error" }] });
    assert.deepEqual(teacherAyat(outOfTime), { uncertain: [], retryLimit: [], unclearAudio: [] });
  });

  it("counts an unclear recording of the ayah the running session is on, once", () => {
    const recording = { surah: 112, ayah: 2, clientAttemptId: "r1" };
    assert.ok(unclearTryCounts(session(), recording, minutes(1)));
    assert.ok(!unclearTryCounts(session(), { ...recording, ayah: 3 }, minutes(1)));
    assert.ok(!unclearTryCounts(session(), { ...recording, surah: 113 }, minutes(1)));
    assert.ok(!unclearTryCounts(session({ status: "completed" }), recording, minutes(1)));
    assert.ok(!unclearTryCounts(session(), recording, minutes(10)));
    const counted = session({ unclearTries: [{ ayah: 2, clientAttemptId: "r1" }] });
    assert.ok(!unclearTryCounts(counted, recording, minutes(1)));
  });

  it("resumes where an incomplete session stopped, and starts over after a completed one", () => {
    assert.equal(startingAyah(null), 1);
    assert.equal(startingAyah({ status: "incomplete", currentAyah: 3 }), 3);
    assert.equal(startingAyah({ status: "completed", currentAyah: 4 }), 1);
  });

  it("counts only the child's attempt for the current ayah, made during the session, once", () => {
    const now = minutes(2);
    assert.equal(attemptProblem(session(), attempt(), now), null);
    assert.equal(attemptProblem(session({ status: "completed" }), attempt(), now), "session_ended");
    assert.equal(attemptProblem(session(), attempt(), minutes(10)), "time_up");
    assert.equal(attemptProblem(session(), attempt({ childId: "c2" }), now), "not_found");
    assert.equal(attemptProblem(session(), attempt({ ayah: 3 }), now), "wrong_ayah");
    assert.equal(attemptProblem(session(), attempt({ surah: 113 }), now), "wrong_ayah");
    assert.equal(
      attemptProblem(session(), attempt({ createdAt: minutes(-1) }), now),
      "before_session",
    );
    const counted = session({ tries: [{ attemptId: "a1", ayah: 2, decision: "error" }] });
    assert.equal(attemptProblem(counted, attempt(), now), "already_counted");
  });
});
