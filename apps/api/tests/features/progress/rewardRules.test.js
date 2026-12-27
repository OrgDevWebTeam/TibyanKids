import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  REWARD_RULES,
  REWARD_SOURCES,
  rewardsView,
  streakFor,
  totalXp,
} from "../../../src/features/progress/services/rewardRules.js";

it("keeps rolling days and shows Monday through Sunday across years without bonus XP", () => {
  const dates = [
    "2026-12-28",
    "2026-12-29",
    "2026-12-30",
    "2026-12-31",
    "2027-01-01",
    "2027-01-02",
    "2027-01-03",
  ];
  const days = new Map(dates.map((date) => [date, 5]));
  const taskDays = new Set(dates);
  const view = (today) => rewardsView(days, today, { taskDays, level: null });
  const sunday = view(dates[6]);
  assert.deepEqual(
    sunday.calendarWeek.map((day) => day.date),
    dates,
  );
  assert.equal(sunday.streak.current, 7);
  assert.equal(sunday.xp.total, 35);
  const monday = view("2027-01-04");
  assert.equal(monday.week.at(-1).date, "2027-01-04");
  assert.equal(monday.calendarWeek[0].date, "2027-01-04");
  assert.equal(monday.calendarWeek[6].date, "2027-01-10");
  assert.ok(monday.calendarWeek.every((day) => !day.active && day.xp === 0));
});

const on = (...days) => new Map(days.map((day) => [day, 10]));

describe("the reward rules (FR-GAM-001, FR-GAM-002)", () => {
  it("rewards learning and effort only", () => {
    assert.deepEqual(REWARD_SOURCES, [
      "quran_session",
      "quran_ayah",
      "activity",
      "family_task",
      "placement",
      "faith_question",
      "character_question",
      "arabic_item",
      "task_done",
      "practice",
    ]);
    assert.equal(REWARD_RULES.POINTS.practice, 0);
    assert.equal(REWARD_RULES.POINTS.task_done, 0);
  });

  it("counts at most 100 XP of each day", () => {
    const days = new Map([
      ["2026-12-01", 500],
      ["2026-12-02", 40],
    ]);
    assert.equal(totalXp(days), 140);
    const view = rewardsView(days, "2026-12-01", { taskDays: new Set(), level: null });
    assert.deepEqual(view.xp, { total: 140, today: 100, dailyLimit: 100 });
  });

  it("counts days in a row, and today never breaks them", () => {
    const days = on("2026-12-30", "2026-12-31", "2027-01-01"); // over the end of a year
    const missed = new Set(["2027-01-02"]);
    const streak = (today) => streakFor(days, today, missed);
    assert.deepEqual(streak("2027-01-01"), { current: 3, longest: 3, activeToday: true });
    assert.deepEqual(streak("2027-01-02"), { current: 3, longest: 3, activeToday: false });
    assert.deepEqual(streak("2027-01-03"), { current: 0, longest: 3, activeToday: false });
  });

  it("starts again after a missed day and remembers the longest", () => {
    const days = on("2026-12-01", "2026-12-02", "2026-12-03", "2026-12-05");
    assert.deepEqual(streakFor(days, "2026-12-05", new Set(["2026-12-04"])), {
      current: 1,
      longest: 3,
      activeToday: true,
    });
    assert.deepEqual(streakFor(new Map(), "2026-12-05"), {
      current: 0,
      longest: 0,
      activeToday: false,
    });
  });

  it("passes over a day with no tasks (Osama, 23/12)", () => {
    const days = on("2026-12-01", "2026-12-04");
    assert.deepEqual(streakFor(days, "2026-12-08"), { current: 2, longest: 2, activeToday: false });
  });

  it("lights a day only with its tasks done, never with XP alone", () => {
    const days = new Map([
      ["2026-12-03", 10],
      ["2026-12-04", 0],
    ]);
    const level = { number: 2, xp: 15, xpNeeded: 60 };
    const view = rewardsView(days, "2026-12-05", { taskDays: new Set(["2026-12-04"]), level });
    assert.equal(view.week.length, 7);
    assert.equal(view.week[0].date, "2026-11-29");
    assert.deepEqual(view.week[4], { date: "2026-12-03", active: false, xp: 10 });
    assert.deepEqual(view.week[5], { date: "2026-12-04", active: true, xp: 0 });
    assert.deepEqual(view.week[6], { date: "2026-12-05", active: false, xp: 0 });
    assert.deepEqual(view.streak, { current: 1, longest: 1, activeToday: false });
    assert.deepEqual(view.level, level);
  });
});
