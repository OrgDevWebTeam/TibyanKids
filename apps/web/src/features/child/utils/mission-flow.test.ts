import { describe, expect, it } from "vitest";
import { childMissions, countDone, isDoneForChild, newlyDone } from "./mission-flow";
import { type FamilyMission } from "@/shared/api/missions-api";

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
  it("is done when the parent confirmed it or its lesson is finished, not at Not yet", () => {
    expect(isDoneForChild(mission({}))).toBe(false);
    expect(isDoneForChild(mission({ childDoneAt: null }))).toBe(false);
    expect(isDoneForChild(mission({ childDoneAt: "2026-12-16T09:00:00.000Z" }))).toBe(true);
    expect(isDoneForChild(mission({ status: "completed" }))).toBe(true);
    expect(isDoneForChild(mission({ status: "completed", childDoneAt: null }))).toBe(false);
  });
});

describe("childMissions", () => {
  it("leaves out what is closed and not done", () => {
    const list = [
      mission({ id: "open", childDoneAt: null }),
      mission({ id: "not-yet", status: "completed", childDoneAt: null }),
      mission({ id: "ended", status: "expired", childDoneAt: null }),
      mission({ id: "done", status: "completed", childDoneAt: "2026-12-16T09:00:00.000Z" }),
    ];
    expect(childMissions(list).map((item) => item.id)).toEqual(["open", "done"]);
  });
});

describe("newlyDone", () => {
  it("counts what was done since the last visit, and nothing on the first", () => {
    expect(newlyDone(["a", "b"], ["a"])).toBe(1);
    expect(newlyDone(["a"], ["a"])).toBe(0);
    expect(newlyDone(["a"], null)).toBe(0);
  });
});
