import { describe, expect, it } from "vitest";
import { toCounts, toStories } from "./growth-api";

describe("toCounts", () => {
  it("keeps the card's own counts in the design's order, zeros too", () => {
    expect(toCounts("arabic", { newLetters: 0, readingSessions: 12, routines: 4 })).toEqual([
      { name: "readingSessions", count: 12 },
      { name: "newLetters", count: 0 },
    ]);
  });

  it("drops what is not a whole number, and Quran has none", () => {
    expect(toCounts("faith", { routines: 2.5, quranSessions: "3" })).toEqual([]);
    expect(toCounts("faith", null)).toEqual([]);
    expect(toCounts("quran", { routines: 2 })).toEqual([]);
  });
});

describe("toStories", () => {
  const line = {
    en: "Completed 2 stories with decision challenges this week.",
    ar: "عدد القصص: 2.",
  };

  it("keeps the week's stories as Maya's API sends them", () => {
    expect(
      toStories({
        line,
        domain: "character",
        value: { en: "Generosity", ar: "الكرم" },
        trend: "rising",
      }),
    ).toEqual({
      line,
      domain: "character",
      value: { en: "Generosity", ar: "الكرم" },
      trend: "rising",
    });
  });

  it("keeps the line without a value when the stories show more than one skill", () => {
    expect(toStories({ line, domain: "character", value: null, trend: "steady" })).toEqual({
      line,
      domain: "character",
      value: null,
      trend: "steady",
    });
  });

  it("drops the stories without a line, a domain it knows or a trend", () => {
    expect(toStories(null)).toBeNull();
    expect(toStories({ domain: "character", value: null, trend: "steady" })).toBeNull();
    expect(toStories({ line, domain: "space", value: null, trend: "steady" })).toBeNull();
    expect(toStories({ line, domain: "character", value: null, trend: "up" })).toBeNull();
  });
});
