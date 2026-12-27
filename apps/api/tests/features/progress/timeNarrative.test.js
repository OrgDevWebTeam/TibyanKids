import "../../helpers/api.js"; // the settings, before the app's files read them
import { describe, it } from "node:test";
import assert from "node:assert/strict";

const { averageMinutes, timeNarrative } =
  await import("../../../src/features/progress/services/planetMinutes.js");

const weeks = ["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"];
const history = (...minutes) =>
  minutes.map((value, index) => ({
    from: weeks[index],
    to: ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-25"][index],
    domains: [{ domain: "faith", minutes: value }],
  }));
const line = (points, today = "2026-12-25") => timeNarrative(points, "week", today).en;

describe("the time on the planets", () => {
  it("is an average over every day of a point", () => {
    const minutes = new Map([
      ["faith 2026-12-21", 10],
      ["faith 2026-12-23", 5],
    ]);
    assert.equal(averageMinutes(minutes, "faith", "2026-12-21", "2026-12-25"), 3);
    assert.equal(averageMinutes(minutes, "arabic", "2026-12-21", "2026-12-25"), 0);
  });

  it("says when a climb began", () => {
    assert.equal(
      line(history(2, 2, 3, 5)),
      "Steady climb since Week 51 — Faith gets the most time.",
    );
    assert.match(line(history(0, 0, 0, 4)), /^More time on the planets since Week 52/);
  });

  it("does not call a week that is not over less time", () => {
    assert.match(line(history(1, 2, 3, 1)), /^Steady climb since Week 50/);
    assert.match(line(history(1, 2, 3, 1), "2027-01-10"), /^Less time on the planets lately/);
  });

  it("tells steady time and no time apart", () => {
    assert.match(line(history(3, 3, 3)), /^Time on the planets is steady/);
    // Only the first week had any
    assert.match(line(history(3, 0, 0, 0)), /^Less time on the planets lately/);
    assert.equal(line(history(0, 0)), "No time on the planets in this period yet.");
  });
});
