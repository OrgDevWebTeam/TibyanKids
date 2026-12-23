import { describe, expect, it } from "vitest";
import { daysOf, moved, regrouped } from "./arabic-plan-api";

describe("the Arabic plan's order", () => {
  it("moves an item one place up or down", () => {
    expect(moved(["W-A", "W-B", "W-C"], 1, -1)).toEqual(["W-B", "W-A", "W-C"]);
    expect(moved(["W-A", "W-B", "W-C"], 1, 1)).toEqual(["W-A", "W-C", "W-B"]);
  });

  it("leaves the list as it is at either end", () => {
    expect(moved(["W-A", "W-B"], 0, -1)).toEqual(["W-A", "W-B"]);
    expect(moved(["W-A", "W-B"], 1, 1)).toEqual(["W-A", "W-B"]);
  });
});

describe("the Arabic plan's days", () => {
  const option = (code: string) => ({ code, text: code, meaning: { ar: null, en: code } });

  it("cuts a level without a plan into days as the API does", () => {
    const plan = {
      level: "beginner" as const,
      stage: "letters" as const,
      days: null,
      updatedAt: null,
      options: ["A", "B", "C", "D"].map(option),
    };
    expect(daysOf(plan)).toEqual([["A", "B", "C"], ["D"]]);
    expect(daysOf({ ...plan, days: [["D", "A"]] })).toEqual([["D", "A"]]);
  });

  it("puts a new order in the same days, each keeping its number of items", () => {
    expect(regrouped([["A", "B"], ["C"]], ["C", "A", "B"])).toEqual([["C", "A"], ["B"]]);
  });
});
