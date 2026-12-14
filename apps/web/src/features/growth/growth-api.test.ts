import { describe, expect, it } from "vitest";
import { toEvidenceBySource } from "./growth-api";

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
