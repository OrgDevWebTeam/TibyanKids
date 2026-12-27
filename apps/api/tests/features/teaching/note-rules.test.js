// Which teacher notes an ended session gets (BE-10), as pure functions
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import {
  attemptDecisionFor,
  categoryOf,
  decisionsFor,
  TEACHER_ERROR_CODES,
  inReviewSample,
  notesFor,
} from "../../../src/features/teaching/services/noteRules.js";

const KEY = randomBytes(32);
const t = (ayah, decision, attemptId = `${ayah}-${decision}`, aiFailed = false) => ({
  ayah,
  decision,
  attemptId,
  aiFailed,
});
const session = (tries, fields = {}) => ({
  _id: "s1",
  surah: 112,
  status: "completed",
  currentAyah: 4,
  tries,
  ...fields,
});
const pick = (notes) => notes.map((n) => [n.source, n.ayah, n.attemptId]);

describe("teacher note rules (BE-10)", () => {
  it("an ayah moved on from after three tries, the last unsure, gets an uncertain_ayah note", () => {
    const notes = notesFor(
      session([
        t(1, "accepted"),
        t(2, "uncertain", "a"),
        t(2, "error", "b"),
        t(2, "uncertain", "c"),
        t(3, "accepted"),
      ]),
      { percent: 0, key: KEY },
    );
    // Not retry_limit, although one try was wrong: there a "correct" counts as a false reject
    assert.deepEqual(pick(notes), [["uncertain_ayah", 2, "c"]]);
    assert.equal(notes[0].aiDecision, "uncertain");
  });

  it("an accepted ayah with a finding for the teacher gets an uncertain_ayah note, never a sample", () => {
    const flagged = { ...t(1, "accepted", "a"), teacherCheck: true };
    const notes = notesFor(session([flagged, t(2, "accepted")]), { percent: 100, key: KEY });
    assert.deepEqual(pick(notes), [
      ["uncertain_ayah", 1, "a"],
      ["review_sample", 2, "2-accepted"],
    ]);
    // As before policy v2, when the same try was "uncertain"
    assert.equal(notes[0].aiDecision, "uncertain");
  });

  it("an ayah the AI failed on goes to the teacher at once", () => {
    const notes = notesFor(session([t(1, "uncertain", "a", true), t(2, "accepted")]), {
      percent: 0,
      key: KEY,
    });
    assert.deepEqual(pick(notes), [["uncertain_ayah", 1, "a"]]);
  });

  it("an ayah moved on from after three wrong tries gets a note with its last try", () => {
    const notes = notesFor(
      session([
        t(1, "error", "a"),
        t(1, "error", "b"),
        t(1, "error", "c"),
        t(2, "error"),
        t(2, "accepted"),
      ]),
      { percent: 0, key: KEY },
    );
    assert.deepEqual(pick(notes), [["retry_limit", 1, "c"]]);
    assert.equal(notes[0].aiDecision, "error");
    assert.deepEqual(decisionsFor("retry_limit"), ["correct", "needs_practice", "poor_audio"]);
  });

  it("unclear tries count toward three: a wrong one gives its recording, none gives unclear_audio", () => {
    const unclear = (ayah) => ({ ayah, reason: "too_quiet", clientAttemptId: `u${ayah}` });
    const notes = notesFor(
      session([t(1, "error", "a"), t(1, "accepted", "b"), t(2, "error", "c")], {
        unclearTries: [unclear(2), unclear(2), unclear(3), unclear(3), unclear(3)],
      }),
      { percent: 0, key: KEY },
    );
    assert.deepEqual(pick(notes), [
      ["retry_limit", 2, "c"],
      ["unclear_audio", 3, null],
    ]);
    assert.deepEqual(decisionsFor("unclear_audio"), ["noted"]);
  });

  it("a session that ran out of time gets a note where it stopped", () => {
    const notes = notesFor(session([t(1, "error")], { status: "incomplete", currentAyah: 1 }), {
      percent: 0,
      key: KEY,
    });
    assert.deepEqual(pick(notes), [["incomplete_session", 1, null]]);
  });

  it("the review sample takes accepted ayat only; unsure tries before an accepted one give no note", () => {
    const all = notesFor(
      session([
        t(1, "accepted"),
        t(2, "uncertain", "a", true),
        t(3, "uncertain"),
        t(3, "accepted"),
      ]),
      { percent: 100, key: KEY },
    );
    assert.deepEqual(pick(all), [
      ["review_sample", 1, "1-accepted"],
      ["uncertain_ayah", 2, "a"],
      ["review_sample", 3, "3-accepted"],
    ]);
    assert.equal(notesFor(session([t(1, "accepted")]), { percent: 0, key: KEY }).length, 0);
  });

  it("the sample is about the share asked for, and always the same for an attempt", () => {
    const ids = Array.from({ length: 4000 }, (_, i) => `attempt-${i}`);
    const share = ids.filter((id) => inReviewSample(id, 10, KEY)).length / ids.length;
    assert.ok(share > 0.08 && share < 0.12, `share ${share}`);
    // The same attempt is always in or always out
    assert.ok(ids.every((id) => inReviewSample(id, 10, KEY) === inReviewSample(id, 10, KEY)));
    // Another key picks other attempts
    const other = randomBytes(32);
    assert.ok(ids.some((id) => inReviewSample(id, 10, KEY) !== inReviewSample(id, 10, other)));
  });

  it("the decisions a teacher can give, and what they mean for the attempt", () => {
    assert.deepEqual(decisionsFor("uncertain_ayah"), ["correct", "needs_practice", "poor_audio"]);
    assert.deepEqual(decisionsFor("review_sample"), ["correct", "needs_practice", "poor_audio"]);
    assert.deepEqual(decisionsFor("incomplete_session"), ["noted"]);
    assert.equal(attemptDecisionFor("correct"), "accepted");
    assert.equal(attemptDecisionFor("needs_practice"), "error");
    assert.equal(attemptDecisionFor("poor_audio"), "poor_audio");
    assert.equal(attemptDecisionFor("noted"), null);
    assert.equal(categoryOf("ERR_MEM_OMISSION"), "memorization");
    assert.equal(categoryOf("ERR_PRON_HARAKA"), "pronunciation");
    assert.equal(categoryOf("ERR_TAJ_GHONNA_OMIT"), "tajweed");
    assert.ok(!TEACHER_ERROR_CODES.some((code) => code.startsWith("ERR_TECH_")));
  });
});
