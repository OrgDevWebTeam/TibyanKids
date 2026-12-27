import { describe, expect, it } from "vitest";
import { weekNumber } from "./weeks";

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
