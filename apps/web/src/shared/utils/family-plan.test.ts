import { describe, expect, it } from "vitest";
import { type FamilyPlan, canBook, isFree } from "./family-plan";

const plan = (oneToOne: number | null, canBookFor: string[]): FamilyPlan => ({
  plan: { key: "free", name: { en: "Free", ar: "مجانية" } },
  limits: {
    children: 1,
    oneToOne,
    groupSessions: 0,
    levelUp: false,
    teacherReview: false,
    placementTest: false,
  },
  canAddChild: false,
  canBookFor,
});

describe("what the family's plan allows", () => {
  it("books while one of the teacher's children has a session left", () => {
    expect(canBook(plan(4, ["a"]), ["a", "b"])).toBe(true);
    expect(canBook(plan(4, ["a"]), ["b"])).toBe(false);
  });
  it("goes by the plan alone before there is a child", () => {
    expect(canBook(plan(0, []), [])).toBe(false);
    expect(canBook(plan(4, []), [])).toBe(true);
    expect(canBook(plan(null, []), [])).toBe(true);
  });
  it("leaves the usual buttons while the plan is not known", () => {
    expect(canBook(undefined, ["a"])).toBe(true);
    expect(isFree(undefined)).toBe(false);
    expect(isFree(plan(0, []))).toBe(true);
  });
});
