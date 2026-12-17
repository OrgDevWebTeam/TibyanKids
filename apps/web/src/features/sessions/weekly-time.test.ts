import { describe, expect, it } from "vitest";
import { type Teacher } from "./sessions-api";
import {
  addDays,
  freeStarts,
  freeTimesOn,
  minutesUntil,
  nextLessonDay,
  soonestFree,
  toClock,
  toMinute,
  weekdayOf,
  zonedNow,
} from "./weekly-time";

// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = zonedNow(new Date(Date.UTC(2026, 11, 3, 14, 10)), "Asia/Amman");

const teacher = (overrides: Partial<Teacher> = {}): Teacher => ({
  id: "t1",
  name: "Mariam Saleh",
  timeZone: "Asia/Amman",
  windows: [
    { weekday: 4, start: "16:00", end: "18:00" },
    { weekday: 6, start: "09:15", end: "10:30" },
  ],
  taken: [],
  nationality: null,
  yearsOfExperience: null,
  subjects: [],
  ...overrides,
});

describe("clock times", () => {
  it("turns HH:MM into minutes and back", () => {
    expect(toMinute("09:30")).toBe(570);
    expect(toMinute("24:00")).toBe(1440);
    expect(toClock(570)).toBe("09:30");
    expect(toClock(0)).toBe("00:00");
  });
});

describe("zonedNow", () => {
  it("reads the day, weekday and minute in the family time zone, not the browser's", () => {
    expect(NOW).toEqual({ today: { year: 2026, month: 12, day: 3 }, weekday: 4, minute: 1030 });
    // 22:30 UTC on Thursday is already Friday in Amman.
    const late = zonedNow(new Date(Date.UTC(2026, 11, 3, 22, 30)), "Asia/Amman");
    expect(late).toEqual({ today: { year: 2026, month: 12, day: 4 }, weekday: 5, minute: 90 });
  });
});

describe("calendar days", () => {
  it("adds days across months and knows their weekday", () => {
    expect(addDays({ year: 2026, month: 12, day: 30 }, 3)).toEqual({
      year: 2027,
      month: 1,
      day: 2,
    });
    expect(weekdayOf({ year: 2026, month: 12, day: 3 })).toBe(4);
  });
});

describe("nextLessonDay", () => {
  it("is today while the lesson has not ended, and next week once it has", () => {
    expect(nextLessonDay({ weekday: 4, end: "17:30" }, NOW)).toEqual({
      year: 2026,
      month: 12,
      day: 3,
    });
    expect(nextLessonDay({ weekday: 4, end: "17:00" }, NOW)).toEqual({
      year: 2026,
      month: 12,
      day: 10,
    });
  });

  it("is the coming weekday otherwise", () => {
    expect(nextLessonDay({ weekday: 1, end: "09:30" }, NOW)).toEqual({
      year: 2026,
      month: 12,
      day: 7,
    });
  });
});

describe("freeStarts", () => {
  it("starts on a multiple of the lesson length, inside the hours, and skips taken times", () => {
    const busy = teacher({ taken: [{ weekday: 4, start: "16:30" }] });
    expect(freeStarts(busy, 30, 4).map(toClock)).toEqual(["16:00", "17:00", "17:30"]);
    // 09:15 is not a multiple of 30 minutes; the first start is 09:30, the last one ends at 10:30.
    expect(freeStarts(busy, 30, 6).map(toClock)).toEqual(["09:30", "10:00"]);
    expect(freeStarts(busy, 30, 0)).toEqual([]);
  });
});

describe("freeTimesOn", () => {
  it("keeps only the times still ahead today, and none on past days", () => {
    expect(freeTimesOn(teacher(), 30, NOW.today, NOW).map(toClock)).toEqual(["17:30"]);
    expect(freeTimesOn(teacher(), 30, addDays(NOW.today, 7), NOW).map(toClock)).toEqual([
      "16:00",
      "16:30",
      "17:00",
      "17:30",
    ]);
    expect(freeTimesOn(teacher(), 30, addDays(NOW.today, -7), NOW)).toEqual([]);
  });
});

describe("soonestFree", () => {
  it("finds the next free time from now", () => {
    const slot = soonestFree(teacher(), 30, NOW);
    expect(slot).toEqual({ day: NOW.today, weekday: 4, start: 1050 });
    expect(slot && minutesUntil(slot, NOW)).toBe(20);
  });

  it("looks into the coming week, up to the same weekday next week", () => {
    const today = teacher({
      windows: [{ weekday: 4, start: "08:00", end: "09:00" }],
    });
    expect(soonestFree(today, 30, NOW)).toEqual({
      day: addDays(NOW.today, 7),
      weekday: 4,
      start: 480,
    });
  });

  it("has nothing when the teacher has no free time", () => {
    expect(soonestFree(teacher({ windows: [] }), 30, NOW)).toBeUndefined();
  });
});
