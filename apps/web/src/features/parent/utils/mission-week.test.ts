import { describe, expect, it } from "vitest";
import { dayKey, weekDays, weekLabel, weekProgress, weekStart } from "./mission-week";
import { type FamilyMission } from "@/shared/api/missions-api";

// Wednesday 25 Nov 2026, 3 pm on the device's calendar.
const NOW = new Date(2026, 10, 25, 15, 0);
const at = (month: number, day: number, hour = 9) => new Date(2026, month, day, hour).toISOString();

const mission = (overrides: Partial<FamilyMission>): FamilyMission => ({
  id: "m",
  status: "pending",
  title: "Share your snack",
  description: "",
  assignedAt: at(10, 25),
  ...overrides,
});

describe("weekStart", () => {
  it("starts the week on Monday, as the API does by default", () => {
    expect(dayKey(weekStart(NOW))).toBe("2026-11-23");
    expect(dayKey(weekStart(new Date(2026, 10, 23, 0, 5)))).toBe("2026-11-23");
    expect(dayKey(weekStart(new Date(2026, 10, 29, 23, 55)))).toBe("2026-11-23");
  });

  it("moves by whole weeks, across months and years", () => {
    expect(dayKey(weekStart(NOW, -1))).toBe("2026-11-16");
    expect(dayKey(weekStart(NOW, 2))).toBe("2026-12-07");
    expect(dayKey(weekStart(new Date(2027, 0, 2), -1))).toBe("2026-12-21");
  });
});

describe("weekDays", () => {
  it("gives the seven days from the first", () => {
    expect(weekDays(weekStart(NOW)).map(dayKey)).toEqual([
      "2026-11-23",
      "2026-11-24",
      "2026-11-25",
      "2026-11-26",
      "2026-11-27",
      "2026-11-28",
      "2026-11-29",
    ]);
  });
});

describe("weekLabel", () => {
  it("names the week by its number and its days, as the design does", () => {
    expect(weekLabel("en", "Week {week} · {range}", weekStart(NOW))).toBe("Week 48 · 23–29 Nov");
    expect(weekLabel("ar", "الأسبوع {week} · {range}", weekStart(NOW))).toBe(
      "الأسبوع 48 · 23–29 نوفمبر",
    );
  });

  it("names both months when the week crosses one", () => {
    expect(weekLabel("en", "Week {week} · {range}", weekStart(NOW, 1))).toBe(
      "Week 49 · 30 Nov – 6 Dec",
    );
  });
});

describe("weekProgress", () => {
  it("marks today, the days all answered, the days partly answered and the days without missions", () => {
    const missions = [
      mission({ id: "a", status: "completed", assignedAt: at(10, 23) }),
      mission({ id: "b", status: "completed", assignedAt: at(10, 23, 17) }),
      mission({ id: "c", status: "completed", assignedAt: at(10, 24) }),
      mission({ id: "d", assignedAt: at(10, 24, 17) }),
      mission({ id: "e", status: "completed", assignedAt: at(10, 25) }),
      mission({ id: "f", assignedAt: at(10, 25, 17) }),
      // Given in another week: not on this card.
      mission({ id: "g", status: "completed", assignedAt: at(10, 21) }),
    ];
    const days = weekProgress(missions, weekStart(NOW), NOW);

    expect(days.map((day) => day.state)).toEqual([
      "done",
      "partial",
      "today",
      "none",
      "none",
      "none",
      "none",
    ]);
    expect(days[1]).toMatchObject({ done: 1, total: 2 });
    expect(days[2]).toMatchObject({ done: 1, total: 2 });
  });

  it("has no today in another week", () => {
    const days = weekProgress([], weekStart(NOW, -1), NOW);
    expect(days.every((day) => day.state === "none")).toBe(true);
  });
});
