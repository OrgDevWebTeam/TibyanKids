import { describe, expect, it } from "vitest";
import {
  axisOf,
  dayProblem,
  growth,
  labelled,
  readChoice,
  showDay,
  showMonths,
  showRange,
  writeChoice,
} from "./revenue";

describe("revenue", () => {
  it("keeps the period in the address", () => {
    for (const address of ["", "?period=week", "?from=2026-09-01&to=2026-11-30"])
      expect(writeChoice(readChoice(address))).toBe(address);
    for (const bad of ["?period=decade", "?from=2026-09-01", "?from=x&to=y", "?period=all"])
      expect(readChoice(bad)).toEqual({ period: "all" });
  });

  it("finds days that are reversed or in the future", () => {
    const today = "2026-12-06";
    expect(dayProblem({ from: "2026-12-01", to: "2026-12-06" }, today)).toBeNull();
    expect(dayProblem({ from: "2026-12-02", to: "2026-12-01" }, today)).toBe("reversed");
    expect(dayProblem({ from: "", to: "2026-12-07" }, today)).toBe("future");
    expect(dayProblem({ from: "2026-12-02", to: "" }, today)).toBeNull();
    // Its year is still being typed
    expect(dayProblem({ from: "2026-12-02", to: "0202-12-05" }, today)).toBeNull();
    expect(dayProblem({ from: "2010-01-01", to: "2026-12-05" }, today)).toBe("long");
  });

  it("writes days and ranges with the day first", () => {
    expect(showDay("en", "2026-12-06")).toBe("6 Dec");
    expect(showRange("en", { from: "2026-12-01", to: "2026-12-06" })).toBe("1–6 Dec 2026");
    expect(showRange("en", { from: "2026-11-30", to: "2026-12-06" })).toBe("30 Nov – 6 Dec 2026");
    expect(showRange("en", { from: "2025-12-01", to: "2026-01-05" })).toBe(
      "1 Dec 2025 – 5 Jan 2026",
    );
    expect(showRange("en", { from: "2026-11-01", to: "2026-11-06" }, false)).toBe("1–6 Nov");
    expect(showRange("ar", { from: "2026-12-06", to: "2026-12-06" })).toBe("6 ديسمبر 2026");
    expect(showMonths("en", { from: "2026-06-01", to: "2026-08-31" }, "2026")).toBe("Jun–Aug");
    expect(showMonths("en", { from: "2025-12-01", to: "2025-12-31" }, "2026")).toBe("Dec 2025");
  });

  it("never makes up a percentage", () => {
    expect(growth(106, 100)).toBeCloseTo(0.06);
    expect(growth(50, 100)).toBe(-0.5);
    expect(growth(100, 100)).toBe(0);
    expect(growth(5, 0)).toBeNull();
    expect(growth(5, -10)).toBeNull();
  });

  it("chooses round lines that hold zero and every amount", () => {
    // $0 to $1,240
    expect(axisOf([85000, 124000], 100)).toEqual([0, 50000, 100000, 150000]);
    expect(axisOf([0], 100)).toEqual([0, 100]);
    expect(axisOf([1900], 100)).toEqual([0, 500, 1000, 1500, 2000]);
    const below = axisOf([-700, 1900], 100);
    expect(below[0]).toBeLessThanOrEqual(-700);
    expect(below.at(-1)).toBeGreaterThanOrEqual(1900);
    expect(below).toContain(0);
    expect(axisOf([-700, -100], 100)).toContain(0);
  });

  it("labels few enough points", () => {
    expect(labelled(7, 11)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(labelled(13, 7)).toEqual([0, 2, 4, 6, 8, 10, 12]);
    expect(labelled(1, 7)).toEqual([0]);
  });
});
