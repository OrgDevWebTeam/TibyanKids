import { describe, expect, it } from "vitest";
import { changeText, statusBars } from "./child-status";
import { PLANET_BARS } from "./growth-cards";

describe("statusBars", () => {
  it("keeps the design's four domains in its order and leaves Quran out", () => {
    const bars = statusBars([
      { domain: "faith", percentage: 80, change: 5, trend: "improved" },
      { domain: "quran" },
      { domain: "arabic", percentage: 64, change: 8, trend: "improved" },
      { domain: "character", percentage: 72, change: 0, trend: "steady" },
      { domain: "future_skills", percentage: null, change: null, trend: null },
    ]);
    expect(bars.map((bar) => bar.domain)).toEqual([
      "character",
      "arabic",
      "future_skills",
      "faith",
    ]);
    expect(bars[0]).toEqual({ domain: "character", percentage: 72, change: 0, trend: "steady" });
    expect(bars[2]).toEqual({
      domain: "future_skills",
      percentage: null,
      change: null,
      trend: null,
    });
  });

  it("adds Quran at the end for the dashboard", () => {
    const bars = statusBars(
      [{ domain: "quran", percentage: 30, change: 30, trend: "improved" }],
      PLANET_BARS,
    );
    expect(bars).toHaveLength(5);
    expect(bars.at(-1)).toMatchObject({ domain: "quran", percentage: 30 });
  });

  it("treats a domain the API leaves out as one with no evidence", () => {
    const bars = statusBars([]);
    expect(bars.every((bar) => bar.percentage === null && bar.trend === null)).toBe(true);
  });

  it("keeps a percentage between 0 and 100", () => {
    const bars = statusBars([
      { domain: "character", percentage: 140 },
      { domain: "arabic", percentage: -3 },
      { domain: "faith", percentage: 49.6 },
    ]);
    expect(bars.map((bar) => bar.percentage)).toEqual([100, 0, null, 50]);
  });
});

describe("changeText", () => {
  it("writes a rise with a plus and a fall with a real minus sign", () => {
    expect(changeText("en", { change: 8, trend: "improved" })).toBe("+8%");
    expect(changeText("en", { change: -8, trend: "declined" })).toBe("−8%");
  });

  it("has no chip text for a steady domain or an unknown change", () => {
    expect(changeText("en", { change: 0, trend: "steady" })).toBeNull();
    expect(changeText("en", { change: null, trend: null })).toBeNull();
  });
});
