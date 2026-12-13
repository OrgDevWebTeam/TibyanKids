import { describe, expect, it } from "vitest";
import { growthChip, nextGoals } from "./growth-cards";

describe("growthChip", () => {
  it("never shows a domain without evidence as a low level", () => {
    expect(growthChip({ status: "not_assessed", level: null })).toBe("notAssessed");
    expect(growthChip(undefined)).toBe("notAssessed");
  });

  it("names the stage of a level from 0 to 5", () => {
    expect(growthChip({ status: "assessed", level: 0 })).toBe("emerging");
    expect(growthChip({ status: "assessed", level: 1 })).toBe("emerging");
    expect(growthChip({ status: "assessed", level: 2 })).toBe("growing");
    expect(growthChip({ status: "assessed", level: 3 })).toBe("growing");
    expect(growthChip({ status: "assessed", level: 5 })).toBe("strong");
  });
});

describe("nextGoals", () => {
  const goal = (id: string) => ({ id, code: id, name: { en: id, ar: id } });

  it("gives the first two goals, past the domains without one", () => {
    const domains = [
      { nextGoal: null },
      { nextGoal: goal("a") },
      { nextGoal: goal("b") },
      { nextGoal: goal("c") },
    ];
    expect(nextGoals(domains).map(({ id }) => id)).toEqual(["a", "b"]);
    expect(nextGoals([{ nextGoal: null }])).toEqual([]);
  });
});
