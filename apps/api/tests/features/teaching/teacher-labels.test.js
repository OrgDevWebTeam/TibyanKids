// Teachers' decisions as labelled data (AI-08), as pure functions. Synthetic notes only.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AI_ERROR_CODES } from "@tibyan/contracts";
import {
  allowedFieldsOnly,
  confusionSummary,
  errorLabels,
  LABEL_FIELDS,
  labelRowFor,
  labelRows,
} from "../../../src/features/teaching/services/teacherLabels.js";
import { MAX_TEACHER_ERRORS } from "../../../src/features/teaching/services/noteRules.js";

const MODEL = "whisper-quran";
const VERSION = "synthetic-version-1";

const note = (fields = {}) => ({
  _id: "n1",
  familyId: "family-1",
  childId: "child-1",
  sessionId: "session-1",
  source: "uncertain_ayah",
  surah: 112,
  ayah: 2,
  attemptId: "a1",
  aiDecision: "uncertain",
  status: "closed",
  decision: "correct",
  errors: [],
  decidedBy: "teacher-1",
  decidedAt: new Date("2026-12-01T00:00:00Z"),
  ...fields,
});
const attempt = (fields = {}) => ({
  _id: "a1",
  familyId: "family-1",
  childId: "child-1",
  level: "beginner",
  result: { model: MODEL, modelVersion: VERSION, decision: "uncertain" },
  ...fields,
});
const row = (fields = {}) => labelRowFor(note(fields), attempt()).row;

describe("teacher labels (AI-08)", () => {
  it("a closed note on an attempt gives one row with the model's and the teacher's decision", () => {
    assert.deepEqual(row(), {
      attemptId: "a1",
      surah: 112,
      ayah: 2,
      level: "beginner",
      source: "uncertain_ayah",
      aiDecision: "uncertain",
      model: MODEL,
      modelVersion: VERSION,
      decision: "correct",
      errors: [],
      audioUsable: true,
      errorCodes: [],
      categories: [],
    });
  });

  it("a needs_practice row keeps each word and code the teacher named", () => {
    const r = row({
      decision: "needs_practice",
      errors: [{ wordIndex: 3, code: "ERR_PRON_HARAKA" }],
    });
    assert.deepEqual(r.errors, [{ wordIndex: 3, code: "ERR_PRON_HARAKA" }]);
    assert.deepEqual(r.errorCodes, ["ERR_PRON_HARAKA"]);
    assert.deepEqual(r.categories, ["pronunciation"]);
  });

  it("each pair holds only wordIndex and code, whatever the saved subdocument has", () => {
    const r = row({
      decision: "needs_practice",
      errors: [{ _id: "sub-1", wordIndex: 2, code: "ERR_MEM_OMISSION", note: "free text" }],
    });
    assert.deepEqual(r.errors, [{ wordIndex: 2, code: "ERR_MEM_OMISSION" }]);
    for (const pair of allowedFieldsOnly(r).errors) {
      assert.deepEqual(Object.keys(pair), ["wordIndex", "code"]);
    }
  });

  it("pairs are kept once and sorted by word, then code", () => {
    const r = row({
      decision: "needs_practice",
      errors: [
        { wordIndex: 4, code: "ERR_TAJ_QALQALA_OMIT" },
        { wordIndex: 2, code: "ERR_PRON_HARAKA" },
        { wordIndex: 2, code: "ERR_MEM_OMISSION" },
        { wordIndex: 4, code: "ERR_TAJ_QALQALA_OMIT" },
        { wordIndex: 10, code: "ERR_MEM_OMISSION" },
      ],
    });
    assert.deepEqual(r.errors, [
      { wordIndex: 2, code: "ERR_MEM_OMISSION" },
      { wordIndex: 2, code: "ERR_PRON_HARAKA" },
      { wordIndex: 4, code: "ERR_TAJ_QALQALA_OMIT" },
      { wordIndex: 10, code: "ERR_MEM_OMISSION" },
    ]);
  });

  it("a pair whose word is not a whole number from 1 is left out and counted, its code is kept", () => {
    const result = labelRowFor(
      note({
        decision: "needs_practice",
        errors: [
          { wordIndex: 0, code: "ERR_MEM_OMISSION" },
          { wordIndex: -1, code: "ERR_MEM_OMISSION" },
          { wordIndex: 1.5, code: "ERR_MEM_OMISSION" },
          { wordIndex: "2", code: "ERR_MEM_OMISSION" },
          { wordIndex: null, code: "ERR_MEM_OMISSION" },
          { code: "ERR_PRON_HARAKA" },
          { wordIndex: 1, code: "ERR_MEM_SUBSTITUTION" },
        ],
      }),
      attempt(),
    );
    assert.deepEqual(result.row.errors, [{ wordIndex: 1, code: "ERR_MEM_SUBSTITUTION" }]);
    assert.equal(result.droppedPairs, 6);
    assert.equal(result.droppedCodes, 0);
    assert.deepEqual(result.row.errorCodes, [
      "ERR_MEM_OMISSION",
      "ERR_MEM_SUBSTITUTION",
      "ERR_PRON_HARAKA",
    ]);
  });

  it("no row carries an id of a family, child or teacher, or any field not allowed", () => {
    const rows = [
      row(),
      row({ decision: "needs_practice", errors: [{ wordIndex: 1, code: "ERR_MEM_OMISSION" }] }),
      row({ decision: "poor_audio" }),
      row({ source: "review_sample", aiDecision: "accepted" }),
    ];
    for (const r of rows.map(allowedFieldsOnly)) {
      assert.deepEqual(Object.keys(r), LABEL_FIELDS);
      for (const pair of r.errors) assert.deepEqual(Object.keys(pair), ["wordIndex", "code"]);
      for (const field of ["familyId", "childId", "decidedBy", "sessionId", "decidedAt", "_id"]) {
        assert.equal(field in r, false, field);
      }
      assert.equal(JSON.stringify(r).includes("family-1"), false);
      assert.equal(JSON.stringify(r).includes("child-1"), false);
      assert.equal(JSON.stringify(r).includes("teacher-1"), false);
    }
  });

  it("allowedFieldsOnly drops any field a row should not have", () => {
    const leaky = { ...row(), childId: "child-1", familyId: "family-1", decidedBy: "teacher-1" };
    assert.deepEqual(Object.keys(allowedFieldsOnly(leaky)), LABEL_FIELDS);
  });

  it("open notes, sessions that ran out of time and notes without an attempt give no row", () => {
    const skip = (fields, saved = attempt()) => labelRowFor(note(fields), saved).skip;
    assert.equal(skip({ status: "open", decision: null }), "open");
    assert.equal(
      skip({ source: "incomplete_session", attemptId: null, aiDecision: null, decision: "noted" }),
      "no_attempt",
    );
    assert.equal(skip({ attemptId: null }), "no_attempt");
    assert.equal(skip({ decision: "noted" }), "no_attempt");
    assert.equal(skip({}, null), "no_saved_attempt");
    assert.equal(skip({ decision: "maybe" }), "unknown_value");
    assert.equal(skip({ aiDecision: "maybe" }), "unknown_value");
  });

  it("poor_audio keeps its row, marked as not usable", () => {
    const r = row({ decision: "poor_audio" });
    assert.equal(r.audioUsable, false);
    assert.equal(r.decision, "poor_audio");
  });

  it("needs_practice with no errors named gives empty codes", () => {
    const r = row({ decision: "needs_practice", errors: [] });
    assert.deepEqual([r.errors, r.errorCodes, r.categories], [[], [], []]);
    const missing = row({ decision: "needs_practice", errors: undefined });
    assert.deepEqual([missing.errors, missing.errorCodes], [[], []]);
  });

  it("codes are sorted and kept once, categories follow the contract's order", () => {
    const r = row({
      decision: "needs_practice",
      errors: [
        { wordIndex: 3, code: "ERR_TAJ_QALQALA_OMIT" },
        { wordIndex: 1, code: "ERR_MEM_OMISSION" },
        { wordIndex: 2, code: "ERR_MEM_OMISSION" },
        { wordIndex: 2, code: "ERR_PRON_HARAKA" },
      ],
    });
    assert.deepEqual(r.errorCodes, ["ERR_MEM_OMISSION", "ERR_PRON_HARAKA", "ERR_TAJ_QALQALA_OMIT"]);
    assert.deepEqual(r.categories, ["memorization", "pronunciation", "tajweed"]);
  });

  it("ERR_TECH_* and unknown codes are left out and counted", () => {
    const labels = errorLabels([
      { wordIndex: 1, code: "ERR_TECH_MODELS_DISAGREE" },
      { wordIndex: 2, code: "ERR_NOT_A_CODE" },
      { wordIndex: 3, code: null },
      { wordIndex: 4, code: "ERR_PRON_LETTER_SUB" },
    ]);
    assert.deepEqual(labels, {
      errors: [{ wordIndex: 4, code: "ERR_PRON_LETTER_SUB" }],
      errorCodes: ["ERR_PRON_LETTER_SUB"],
      categories: ["pronunciation"],
      dropped: 3,
      droppedPairs: 0,
    });
  });

  it("the most errors a teacher can name (20) all reach the row", () => {
    const codes = AI_ERROR_CODES.filter((c) => !c.startsWith("ERR_TECH_"));
    const errors = Array.from({ length: MAX_TEACHER_ERRORS }, (_, i) => ({
      wordIndex: i + 1,
      code: codes[i % codes.length],
    }));
    const r = labelRowFor(note({ decision: "needs_practice", errors }), attempt());
    assert.deepEqual(r.row.errorCodes, [...codes].sort());
    assert.deepEqual(r.row.errors, errors);
    assert.equal(r.row.errors.length, MAX_TEACHER_ERRORS);
    assert.equal(r.droppedCodes, 0);
    assert.equal(r.droppedPairs, 0);
  });

  it("errors are not read for a decision other than needs_practice", () => {
    const r = row({ decision: "correct", errors: [{ wordIndex: 1, code: "ERR_MEM_OMISSION" }] });
    assert.deepEqual([r.errors, r.errorCodes], [[], []]);
  });

  it("labelRows counts every note it leaves out", () => {
    const attempts = new Map([["a1", attempt()]]);
    const result = labelRows(
      [
        note(),
        note({ status: "open", decision: null }),
        note({ source: "incomplete_session", attemptId: null, decision: "noted" }),
        note({ attemptId: "gone" }),
        note({
          decision: "needs_practice",
          errors: [{ wordIndex: 1, code: "ERR_TECH_MODELS_DISAGREE" }],
        }),
      ],
      attempts,
    );
    assert.equal(result.rows.length, 2);
    assert.deepEqual(result.skipped, {
      open: 1,
      no_attempt: 1,
      no_saved_attempt: 1,
      unknown_value: 0,
    });
    assert.equal(result.droppedCodes, 1);
    assert.equal(result.droppedPairs, 0);
  });
});

describe("confusion summary for the evaluation report (AI-07)", () => {
  const rows = [
    row({ source: "review_sample", aiDecision: "accepted", decision: "correct" }),
    row({
      source: "review_sample",
      aiDecision: "accepted",
      decision: "needs_practice",
      errors: [{ wordIndex: 1, code: "ERR_PRON_HARAKA" }],
    }),
    row({ decision: "correct" }),
    row({ decision: "correct" }),
    row({
      decision: "needs_practice",
      errors: [
        { wordIndex: 1, code: "ERR_MEM_OMISSION" },
        { wordIndex: 2, code: "ERR_TAJ_QALQALA_OMIT" },
      ],
    }),
    row({ source: "retry_limit", aiDecision: "error", decision: "correct" }),
    row({ source: "review_sample", aiDecision: "accepted", decision: "poor_audio" }),
    row({ decision: "poor_audio" }),
  ];

  it("counts model decision x teacher decision per model and version, without poor_audio", () => {
    const { byModel } = confusionSummary(rows);
    const summary = byModel[`${MODEL}@${VERSION}`];
    assert.equal(summary.rows, 6);
    assert.deepEqual(summary.matrix, {
      accepted: { correct: 1, needs_practice: 1 },
      uncertain: { correct: 2, needs_practice: 1 },
      error: { correct: 1, needs_practice: 0 },
    });
    assert.equal(summary.falseAccepts, 1);
    assert.equal(summary.unneededReviews, 2);
    assert.equal(summary.falseRejects, 1);
    assert.deepEqual(summary.needsPracticeByCategory, {
      memorization: 1,
      pronunciation: 1,
      tajweed: 1,
      technical: 0,
    });
  });

  it("counts poor_audio apart, and how many the model had accepted (quality-gate misses)", () => {
    assert.deepEqual(confusionSummary(rows).poorAudio, {
      total: 2,
      aiAccepted: 1,
      aiUncertain: 1,
      aiError: 0,
    });
  });

  it("keeps each model version apart", () => {
    const other = { ...rows[0], modelVersion: "synthetic-version-2" };
    const { byModel } = confusionSummary([rows[0], other]);
    assert.deepEqual(Object.keys(byModel).sort(), [
      `${MODEL}@${VERSION}`,
      `${MODEL}@synthetic-version-2`,
    ]);
  });

  it("no rows give an empty summary", () => {
    assert.deepEqual(confusionSummary([]), {
      byModel: {},
      poorAudio: { total: 0, aiAccepted: 0, aiUncertain: 0, aiError: 0 },
    });
  });
});
