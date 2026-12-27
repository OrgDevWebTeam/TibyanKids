import { describe, expect, it } from "vitest";
import { type GrowthWeek } from "@/features/parent/api/growth-api";
import { chartTop, markedPoints, minutesOf } from "./growth-history";

const week = (from: string, arabic: number): GrowthWeek => ({
  from,
  to: from,
  domains: [{ domain: "arabic", minutes: arabic }],
});

describe("minutesOf", () => {
  it("gives a planet's minutes in each point, and 0 for a planet that is not there", () => {
    const history = [week("2026-10-12", 0), week("2026-10-19", 12.5)];
    expect(minutesOf(history, "arabic")).toEqual([0, 12.5]);
    expect(minutesOf(history, "faith")).toEqual([0, 0]);
  });
});

describe("chartTop", () => {
  it("leaves room above the longest time, also when there is none", () => {
    expect(chartTop([4, 20, 8])).toBe(25);
    expect(chartTop([0, 0])).toBeGreaterThan(0);
    expect(chartTop([])).toBeGreaterThan(0);
  });
});

describe("markedPoints", () => {
  it("marks every point up to 8, then 8 spread from the first to the last", () => {
    expect(markedPoints(3)).toEqual([0, 1, 2]);
    expect(markedPoints(8)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    const many = markedPoints(52);
    expect(many).toHaveLength(8);
    expect([many[0], many.at(-1)]).toEqual([0, 51]);
  });
});
