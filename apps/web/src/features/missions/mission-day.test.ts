import { describe, expect, it } from "vitest";
import { dayProgress, pendingFromEarlier, splitPending, todaysMissions } from "./mission-day";
import { type FamilyMission } from "./missions-api";

const NOW = new Date(2026, 10, 25, 15, 0);
const at = (day: number, hour = 9) => new Date(2026, 10, day, hour).toISOString();

const mission = (overrides: Partial<FamilyMission>): FamilyMission => ({
  id: "m",
  status: "pending",
  title: "Share your snack",
  description: "",
  assignedAt: at(25),
  ...overrides,
});

describe("todaysMissions", () => {
  it("keeps missions given today or answered today", () => {
    const given = mission({ id: "given" });
    const answered = mission({
      id: "answered",
      status: "completed",
      assignedAt: at(23),
      completedAt: at(25, 8),
    });
    const old = mission({
      id: "old",
      status: "completed",
      assignedAt: at(22),
      completedAt: at(23),
    });
    expect(todaysMissions([given, answered, old], NOW).map((m) => m.id)).toEqual([
      "given",
      "answered",
    ]);
  });
});

describe("pendingFromEarlier", () => {
  it("keeps open missions from an earlier day only", () => {
    const yesterday = mission({ id: "yesterday", assignedAt: at(24) });
    const today = mission({ id: "today" });
    const done = mission({ id: "done", status: "completed", assignedAt: at(24) });
    expect(pendingFromEarlier([yesterday, today, done], NOW).map((m) => m.id)).toEqual([
      "yesterday",
    ]);
  });
});

describe("splitPending", () => {
  it("keeps the latest day's missions and names the day of the others", () => {
    const yesterday = mission({ id: "yesterday", assignedAt: at(24) });
    const saturday = mission({ id: "saturday", assignedAt: at(22) });
    const split = splitPending([saturday, yesterday]);
    expect(split.latest.map((m) => m.id)).toEqual(["yesterday"]);
    expect(split.rest.map((m) => m.id)).toEqual(["saturday"]);
    expect(split.restDay?.getDate()).toBe(22);
  });

  it("names no day when the others are from several days", () => {
    const split = splitPending([
      mission({ id: "a", assignedAt: at(24) }),
      mission({ id: "b", assignedAt: at(22) }),
      mission({ id: "c", assignedAt: at(21) }),
    ]);
    expect(split.rest).toHaveLength(2);
    expect(split.restDay).toBeUndefined();
  });

  it("has nothing for no missions", () => {
    expect(splitPending([])).toEqual({ latest: [], rest: [] });
  });
});

describe("dayProgress", () => {
  it("counts the answered missions among today's", () => {
    expect(dayProgress([mission({ status: "completed" }), mission({})])).toEqual({
      done: 1,
      total: 2,
    });
  });
});
