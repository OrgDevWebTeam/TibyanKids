// The Quran session rules (BE-02), as pure functions
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  afterAttempt,
  attemptProblem,
  ayatInSurah,
  deadlineFrom,
  isTimeUp,
  retryLimitAyat,
  RETRY_LIMIT,
  startingAyah,
  SESSION_MINUTES,
} from "../../src/quran/sessionRules.js";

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
  it("lasts 10 minutes", () => {
    assert.equal(SESSION_MINUTES, 10);
    assert.ok(!isTimeUp(session(), minutes(9.9)));
    assert.ok(isTimeUp(session(), minutes(10)));
  });

  it("moves on after accepted or uncertain, and stays after an error", () => {
    assert.deepEqual(afterAttempt(session(), "accepted"), { status: "active", currentAyah: 3 });
    assert.deepEqual(afterAttempt(session(), "uncertain"), { status: "active", currentAyah: 3 });
    assert.deepEqual(afterAttempt(session(), "error"), { status: "active", currentAyah: 2 });
  });

  it("is completed after the last ayah moves on, and not after an error on it", () => {
    const last = session({ currentAyah: ayatInSurah(112) });
    assert.equal(afterAttempt(last, "accepted").status, "completed");
    assert.equal(afterAttempt(last, "uncertain").status, "completed");
    assert.equal(afterAttempt(last, "error").status, "active");
  });

  it("moves on after the third wrong try of the same ayah in the session", () => {
    assert.equal(RETRY_LIMIT, 3);
    const wrong = (ayah) => ({ ayah, decision: "error" });
    const twice = session({ tries: [wrong(2), wrong(2)] });
    assert.deepEqual(afterAttempt(twice, "error"), { status: "active", currentAyah: 3 });
    // Wrong tries of another ayah, and uncertain ones, do not count
    const others = session({ tries: [wrong(1), wrong(1), { ayah: 2, decision: "uncertain" }] });
    assert.deepEqual(afterAttempt(others, "error"), { status: "active", currentAyah: 2 });
    // The last ayah: the session is completed
    const last = session({ currentAyah: ayatInSurah(112), tries: [wrong(4), wrong(4)] });
    assert.equal(afterAttempt(last, "error").status, "completed");
  });

  it("names the ayat the child moved on from after the retry limit", () => {
    const tries = [1, 2, 2, 2, 3, 3].map((ayah) => ({ ayah, decision: "error" }));
    assert.deepEqual(retryLimitAyat(tries), [2]);
    assert.deepEqual(retryLimitAyat([]), []);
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
