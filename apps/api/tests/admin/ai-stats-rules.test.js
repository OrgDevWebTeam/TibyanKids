import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupStats, percentile, rateOf, statsWindow } from "../../src/admin/aiStats.js";
import { ageBandOn } from "../../src/Models/Child.js";

const NOW = new Date("2026-12-07T15:00:00Z");

describe("AI statistics rules (AI-06)", () => {
  it("takes percentiles by nearest rank", () => {
    const values = [100, 200, 300, 400, 500, 20000];
    assert.equal(percentile(values, 0.5), 300); // rank ceil(3) = 3
    assert.equal(percentile(values, 0.95), 20000); // rank ceil(5.7) = 6
    assert.equal(percentile([7], 0.5), 7);
    assert.equal(percentile([1, 2, 3, 4, 5], 0.95), 5);
  });

  it("hides a rate under 5 items, and rounds it to 3 decimals", () => {
    assert.equal(rateOf(1, 4), null);
    assert.equal(rateOf(0, 0), null);
    assert.equal(rateOf(1, 5), 0.2);
    assert.equal(rateOf(1, 6), 0.167);
  });

  it("is the last 7 UTC days by default, today included", () => {
    const window = statsWindow({}, NOW);
    assert.equal(window.from, "2026-12-01");
    assert.equal(window.to, "2026-12-07");
    assert.equal(window.days.length, 7);
    assert.equal(window.start.toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(window.end.toISOString(), "2026-12-08T00:00:00.000Z");
  });

  it("takes 7 days back from the given end, and one day when both dates are the same", () => {
    assert.equal(statsWindow({ to: "2026-03-02" }, NOW).from, "2026-02-24");
    assert.deepEqual(statsWindow({ from: "2026-11-10", to: "2026-11-10" }, NOW).days, [
      "2026-11-10",
    ]);
  });

  it("refuses a window the contract does not allow", () => {
    assert.ok(statsWindow({ from: "2026-12-08", to: "2026-12-07" }, NOW).problem);
    assert.ok(statsWindow({ from: "2026-02-31", to: "2026-03-02" }, NOW).problem);
    assert.ok(statsWindow({ from: "2026-03-01", to: "2026-02-30" }, NOW).problem);
    // JavaScript turns 30 February into 2 March: the window would still look right
    assert.ok(statsWindow({ from: "2026-02-30", to: "2026-03-05" }, NOW).problem);
    assert.ok(statsWindow({ from: "2026-02-20", to: "2026-02-30" }, NOW).problem);
    // 90 days is the most
    assert.equal(statsWindow({ from: "2026-09-09", to: "2026-12-07" }, NOW).days.length, 90);
    assert.ok(statsWindow({ from: "2026-09-08", to: "2026-12-07" }, NOW).problem);
  });

  it("counts an empty group, with no rate and no time", () => {
    const empty = groupStats([]);
    assert.equal(empty.attempts, 0);
    assert.deepEqual(empty.decisionRates, { accepted: null, error: null, uncertain: null });
    assert.equal(empty.fallbackRate, null);
    assert.equal(empty.latencyMs, null);
  });

  it("gives a child's age band on the day asked, and none outside 6 to 14", () => {
    const dob = new Date("2012-06-15T00:00:00Z");
    assert.equal(ageBandOn(dob, new Date("2026-06-14T00:00:00Z")), "12-14"); // 13, the day before
    assert.equal(ageBandOn(dob, new Date("2026-06-15T00:00:00Z")), "12-14"); // 14 on the birthday
    assert.equal(ageBandOn(dob, new Date("2027-06-15T00:00:00Z")), null); // 15
    assert.equal(
      ageBandOn(new Date("2020-01-01T00:00:00Z"), new Date("2026-12-31T00:00:00Z")),
      "6-8",
    );
  });
});
