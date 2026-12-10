import { describe, expect, it } from "vitest";
import { type GrowthWeek } from "./growth-api";
import { lastLevelled, lineRuns, weekNumber, weeklyLevels } from "./growth-history";

const week = (
  from: string,
  character: number | null,
  arabic: number | null = null,
): GrowthWeek => ({
  from,
  to: from,
  domains: [
    {
      domain: "character",
      status: character === null ? "not_assessed" : "assessed",
      level: character,
      evidenceCount: character === null ? 0 : 1,
    },
    {
      domain: "arabic",
      status: arabic === null ? "not_assessed" : "assessed",
      level: arabic,
      evidenceCount: arabic === null ? 0 : 1,
    },
  ],
});

describe("weeklyLevels", () => {
  it("gives each week's level, oldest first, and null when the domain was not assessed", () => {
    const history = [week("2026-10-12", null), week("2026-10-19", 1, 2), week("2026-10-26", 3)];
    expect(weeklyLevels(history, "character")).toEqual([null, 1, 3]);
    expect(weeklyLevels(history, "arabic")).toEqual([null, 2, null]);
  });

  it("treats a missing domain as not assessed, never as level 0", () => {
    expect(weeklyLevels([week("2026-10-12", 2)], "faith")).toEqual([null]);
  });

  it("keeps a level inside 0 to 5", () => {
    expect(weeklyLevels([week("2026-10-12", 9), week("2026-10-19", -1)], "character")).toEqual([
      5, 0,
    ]);
  });
});

describe("lineRuns and lastLevelled", () => {
  it("breaks the line where a week has no level", () => {
    expect(lineRuns([null, 1, 2, null, 3, null, 4, 4])).toEqual([[1, 2], [4], [6, 7]]);
    expect(lineRuns([null, null])).toEqual([]);
  });

  it("ends the line on the latest week with a level", () => {
    expect(lastLevelled([1, 2, null])).toBe(1);
    expect(lastLevelled([null, null])).toBe(-1);
  });
});

describe("weekNumber", () => {
  it("names the week as the design does (31 Aug 2026 is week 36, 24 Nov 2026 week 48)", () => {
    expect(weekNumber("2026-08-31")).toBe(36);
    expect(weekNumber("2026-11-23")).toBe(48);
  });

  it("uses the middle day, so a week starting on Saturday or Sunday keeps its number", () => {
    expect(weekNumber("2026-11-21")).toBe(48);
    expect(weekNumber("2026-11-22")).toBe(48);
    expect(weekNumber("2026-11-23")).toBe(48);
  });

  it("counts across the new year", () => {
    expect(weekNumber("2026-12-28")).toBe(53);
    expect(weekNumber("2027-01-04")).toBe(1);
  });
});
