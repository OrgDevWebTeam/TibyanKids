import "../../helpers/api.js"; // the settings, before the app's files read them
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { getPeriods } = await import("../../../src/features/progress/services/growthHistory.js");
const { arabicResult } = await import("../../../src/features/progress/services/planetPractice.js");

const spans = ({ points }) => points.map(({ from, to }) => `${from} ${to}`);

describe("the points of the growth history", () => {
  it("runs in calendar weeks from the day the child was added to today", () => {
    // A Wednesday to a Friday, and weeks start on Monday
    const periods = getPeriods("2026-12-02", "2026-12-25");
    assert.equal(periods.step, "week");
    assert.deepEqual(spans(periods), [
      "2026-12-02 2026-12-06",
      "2026-12-07 2026-12-13",
      "2026-12-14 2026-12-20",
      "2026-12-21 2026-12-25",
    ]);
  });

  it("goes in days while there are fewer than three weeks or months", () => {
    for (const period of ["week", "month", "year"]) {
      const periods = getPeriods("2026-12-21", "2026-12-25", { period });
      assert.equal(periods.step, "day");
      assert.equal(periods.points.length, 5);
      assert.deepEqual(periods.points[0], { from: "2026-12-21", to: "2026-12-21" });
    }
  });

  it("uses weeks for a month view of a child added last month", () => {
    const periods = getPeriods("2026-11-20", "2026-12-25", { period: "month" });
    assert.equal(periods.step, "week");
    assert.equal(periods.points.at(-1).to, "2026-12-25");
  });

  it("gives every month since the first day, and a year its last 12 months", () => {
    const month = getPeriods("2025-03-10", "2026-12-25", { period: "month" });
    assert.equal(month.points.length, 22);
    assert.deepEqual(month.points[0], { from: "2025-03-10", to: "2025-03-31" });
    const year = getPeriods("2025-03-10", "2026-12-25", { period: "year" });
    assert.equal(year.points.length, 12);
    assert.equal(year.points[0].from, "2026-01-01");
  });

  it("gives one day for a child added today", () => {
    assert.deepEqual(spans(getPeriods("2026-12-25", "2026-12-25")), ["2026-12-25 2026-12-25"]);
  });
});

describe("what an Arabic step says about the child", () => {
  const step = (fields) => arabicResult({ stage: "words", correct: false, ...fields });

  it("follows the answer, and a letter only proves taking part", () => {
    assert.equal(step({ correct: true }), "met");
    assert.equal(step({}), "not_met");
    assert.equal(step({ stage: "letters", correct: true }), "partly_met");
  });

  it("says nothing when the reading could not be judged", () => {
    assert.equal(step({ unclear: true }), null);
    assert.equal(step({ aiFailure: "timeout" }), null);
    assert.equal(step({ result: { decision: "uncertain" } }), null);
    assert.equal(step({ correct: true, teacherDecision: "poor_audio" }), null);
  });

  it("lets the teacher's decision win", () => {
    assert.equal(step({ unclear: true, teacherDecision: "accepted" }), "met");
    assert.equal(step({ correct: true, teacherDecision: "error" }), "not_met");
  });
});
