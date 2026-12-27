import { describe, expect, it } from "vitest";
import { type FreeSlot } from "@/shared/api/sessions-api";
import {
  addDays,
  type CalendarDay,
  freeTimesOn,
  hoursOn,
  instantOf,
  minutesUntil,
  type Openings,
  nextLessonDay,
  soonestFree,
  toClock,
  toMinute,
  weekdayOf,
  zonedNow,
} from "./weekly-time";

// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = zonedNow(new Date(Date.UTC(2026, 11, 3, 14, 10)), "Asia/Amman");

// Thursday 17:10 in Amman, as an instant.
const AT = new Date(Date.UTC(2026, 11, 3, 14, 10));

/** A slot as the API sends it: the teacher's weekday, hour and date, and the instant. */
const slot = (
  weekday: FreeSlot["weekday"],
  start: string,
  date: string,
  startsAt: string,
): FreeSlot => ({ weekday, start, date, startsAt });

const teacher = (overrides: Partial<Openings> = {}): Openings => ({
  timeZone: "Asia/Amman",
  familyTimeZone: "Asia/Amman",
  freeSlots: [
    slot(4, "17:30", "2026-12-03", "2026-12-03T14:30:00.000Z"),
    slot(4, "16:00", "2026-12-10", "2026-12-10T13:00:00.000Z"),
  ],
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

describe("minutesUntil", () => {
  it("counts from now to a day and a time", () => {
    expect(minutesUntil({ day: NOW.today, weekday: 4, start: 1050 }, NOW)).toBe(20);
  });
});

describe("instantOf", () => {
  it("is the instant of a wall clock time, on both sides of a clock change", () => {
    const at = (month: number, day: number, minute: number, zone: string) =>
      new Date(instantOf({ year: 2027, month, day }, minute, zone)).toISOString();
    expect(at(1, 4, 0, "Asia/Amman")).toBe("2027-01-03T21:00:00.000Z");
    // London moves to summer time on 28 March 2027 at 01:00 UTC.
    expect(at(3, 28, 0, "Europe/London")).toBe("2027-03-28T00:00:00.000Z");
    expect(at(3, 28, 180, "Europe/London")).toBe("2027-03-28T02:00:00.000Z");
    expect(at(3, 29, 0, "Europe/London")).toBe("2027-03-28T23:00:00.000Z");
  });
});

describe("freeTimesOn", () => {
  const starts = (from: Openings, day: CalendarDay, now = AT) =>
    freeTimesOn(from, day, now).map(({ start }) => toClock(start));

  it("repeats the slots every week, and keeps only the times still ahead", () => {
    expect(starts(teacher(), NOW.today)).toEqual(["17:30"]);
    expect(starts(teacher(), addDays(NOW.today, 7))).toEqual(["16:00", "17:30"]);
    expect(starts(teacher(), addDays(NOW.today, 8))).toEqual([]);
    expect(starts(teacher(), addDays(NOW.today, -7))).toEqual([]);
  });

  it("shows the family's hour, and keeps the teacher's to book", () => {
    const [first] = freeTimesOn(teacher({ familyTimeZone: "UTC" }), NOW.today, AT);
    expect(first).toEqual({
      day: NOW.today,
      start: 14 * 60 + 30,
      at: Date.UTC(2026, 11, 3, 14, 30),
      slot: { weekday: 4, start: "17:30" },
    });
  });

  it("moves to the family's day when it is another one", () => {
    // Friday 01:00 in Amman is Thursday 17:00 in New York.
    const early = teacher({
      familyTimeZone: "America/New_York",
      freeSlots: [slot(5, "01:00", "2026-12-04", "2026-12-03T22:00:00.000Z")],
    });
    expect(freeTimesOn(early, NOW.today, AT)).toMatchObject([
      { day: NOW.today, start: 17 * 60, slot: { weekday: 5, start: "01:00" } },
    ]);
    expect(starts(early, addDays(NOW.today, 1))).toEqual([]);
    expect(starts(early, addDays(NOW.today, 7))).toEqual(["17:00"]);
  });

  it("moves the family's hour when the clocks change in one country only", () => {
    const london = teacher({ familyTimeZone: "Europe/London" });
    const now = new Date(Date.UTC(2027, 2, 20));
    expect(starts(london, { year: 2027, month: 3, day: 25 }, now)).toEqual(["13:00", "14:30"]);
    expect(starts(london, { year: 2027, month: 4, day: 1 }, now)).toEqual(["14:00", "15:30"]);
  });
});

describe("soonestFree", () => {
  it("finds the next free time from now", () => {
    expect(soonestFree(teacher(), AT)).toMatchObject({ day: NOW.today, start: 1050 });
  });

  it("looks into the coming week, up to the same weekday next week", () => {
    const later = new Date(Date.UTC(2026, 11, 3, 14, 40));
    expect(soonestFree(teacher(), later)).toMatchObject({
      day: addDays(NOW.today, 7),
      start: 16 * 60,
    });
  });

  it("has nothing when the teacher has no free time", () => {
    expect(soonestFree(teacher({ freeSlots: [] }), AT)).toBeUndefined();
  });
});

describe("hoursOn", () => {
  const teacher = { timeZone: "Asia/Amman", familyTimeZone: "UTC", freeSlots: [] };
  const now = new Date("2026-12-18T12:00:00Z");
  const monday = { year: 2026, month: 12, day: 21 };
  const startsOf = (hours: { start: number }[]) => hours.map((hour) => toClock(hour.start));

  it("gives every hour of the day, in the teacher's time zone as the API takes it", () => {
    const hours = hoursOn(teacher, [], monday, now);
    expect(hours).toHaveLength(24);
    // Monday 21 Dec, 4 PM UTC is 7 PM in Amman (UTC+3)
    expect(hours[16]).toEqual({
      day: monday,
      start: 16 * 60,
      at: Date.parse("2026-12-21T16:00:00Z"),
      slot: { weekday: 1, start: "19:00" },
    });
    // 10 PM UTC is already Tuesday there
    expect(hours[22]?.slot).toEqual({ weekday: 2, start: "01:00" });
  });

  it("leaves out the hours that have started", () => {
    const hours = hoursOn(teacher, [], { year: 2026, month: 12, day: 18 }, now);
    expect(startsOf(hours)[0]).toBe("13:00");
    expect(hoursOn(teacher, [], { year: 2026, month: 12, day: 17 }, now)).toEqual([]);
  });

  it("leaves out an hour the teacher is busy in, even for a part of it", () => {
    const busyAt = (start: string) => ({
      day: monday,
      start: toMinute(start),
      at: Date.parse(`2026-12-21T${start}:00Z`),
      slot: { weekday: 1 as const, start },
    });
    const starts = startsOf(hoursOn(teacher, [busyAt("09:00"), busyAt("15:30")], monday, now));
    expect(starts).toHaveLength(21);
    for (const taken of ["09:00", "15:00", "16:00"]) expect(starts).not.toContain(taken);
    expect(starts).toContain("10:00");
  });

  it("keeps the teacher's whole hours for a family half an hour away", () => {
    // Kolkata is UTC+5:30, Amman UTC+3
    const hours = hoursOn({ ...teacher, familyTimeZone: "Asia/Kolkata" }, [], monday, now);
    expect(startsOf(hours)[0]).toBe("00:30");
    expect(hours[0]?.slot).toEqual({ weekday: 0, start: "22:00" });
  });
});
