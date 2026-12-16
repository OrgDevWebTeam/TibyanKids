import { describe, expect, it } from "vitest";
import { countDone, isDoneForChild } from "./mission-flow";
import { type FamilyMission } from "./missions-api";

const mission = (extra: Partial<FamilyMission>): FamilyMission => ({
  id: "m1",
  status: "pending",
  title: "Good habit",
  description: "",
  assignedAt: "2026-12-16T08:00:00.000Z",
  ...extra,
});

describe("countDone", () => {
  it("counts the done missions", () => {
    expect(countDone([true, false])).toBe(1);
    expect(countDone([])).toBe(0);
  });

  it("gives no number while the API cannot say it for every mission", () => {
    expect(countDone([true, undefined])).toBeUndefined();
  });
});

describe("isDoneForChild", () => {
  it("is done when the child said so or the parent answered", () => {
    expect(isDoneForChild(mission({}))).toBe(false);
    expect(isDoneForChild(mission({ childDoneAt: null }))).toBe(false);
    expect(isDoneForChild(mission({ childDoneAt: "2026-12-16T09:00:00.000Z" }))).toBe(true);
    expect(isDoneForChild(mission({ status: "completed" }))).toBe(true);
  });
});
