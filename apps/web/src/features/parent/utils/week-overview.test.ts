import { describe, expect, it } from "vitest";
import { isEmptyWeek, weekDayStates, type WeekOverview } from "./week-overview";

const WEEK: WeekOverview = {
  from: "2026-12-21",
  to: "2026-12-27",
  today: "2026-12-23",
  current: true,
  progress: [{ domain: "quran", percentage: 0, change: null, trend: null }],
  dailyActivity: [21, 22, 23, 24, 25, 26, 27].map((day) => ({
    date: `2026-12-${day}`,
    active: false,
  })),
  tasks: [],
  reviews: [],
};

describe("weekDayStates", () => {
  it("counts a day as rest only once it is over", () => {
    const dailyActivity = WEEK.dailyActivity.map((day, index) => ({ ...day, active: index === 0 }));
    expect(weekDayStates({ ...WEEK, dailyActivity }).map((day) => day.state)).toEqual([
      "active",
      "rest",
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
      "upcoming",
    ]);
  });
});

describe("isEmptyWeek", () => {
  it("is a week with no learning, tasks or reviews", () => {
    expect(isEmptyWeek(WEEK)).toBe(true);
    expect(
      isEmptyWeek({ ...WEEK, progress: [{ domain: "quran", percentage: 10, change: 10 }] }),
    ).toBe(false);
  });
});
