import { describe, expect, it } from "vitest";
import { toEvidenceBySource, toStories } from "./growth-api";

describe("toEvidenceBySource", () => {
  it("keeps the whole counts above 0 of the sources it knows", () => {
    expect(toEvidenceBySource({ observation: 14, activity: 9, assessment: 0 })).toEqual({
      observation: 14,
      activity: 9,
    });
  });

  it("drops counts that are not whole numbers and sources it cannot name", () => {
    expect(
      toEvidenceBySource({ observation: 2.5, activity: "3", assessment: -1, story_decision: 4 }),
    ).toBeNull();
  });

  it("is null when the API sends nothing", () => {
    expect(toEvidenceBySource(undefined)).toBeNull();
    expect(toEvidenceBySource(null)).toBeNull();
    expect(toEvidenceBySource({})).toBeNull();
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
