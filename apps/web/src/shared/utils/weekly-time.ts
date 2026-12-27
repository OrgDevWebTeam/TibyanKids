import { type FreeSlot, type Weekday, type WeeklySlot } from "@/shared/api/sessions-api";

// Weekly lessons in days and hours (FE-09). The API keeps a lesson as a weekday and a start time in
// the teacher's time zone, the same every week; a family reads it in its own (docs/contracts/lessons.md,
// Times and time zones). Every calculation here names its time zone, never the browser's own.

/** A calendar day in a time zone. `month` is 1 to 12. */
export type CalendarDay = { year: number; month: number; day: number };

/** Where "now" is in a time zone. */
export type ZonedNow = { today: CalendarDay; weekday: Weekday; minute: number };

/** A free start time on a given day: minutes after midnight. */
export type DaySlot = { day: CalendarDay; weekday: Weekday; start: number };

/** A time a child can book: the day and the minute the family reads, and the slot the API takes. */
export type FreeTime = {
  day: CalendarDay;
  start: number;
  /** The instant it starts, in milliseconds. */
  at: number;
  /** In the teacher's time zone, to send as it came. */
  slot: WeeklySlot;
};

/** What a teacher's free times are worked out from. */
export type Openings = { timeZone: string; familyTimeZone: string; freeSlots: FreeSlot[] };

const DAY_MINUTES = 24 * 60;
const MINUTE_MS = 60_000;

/** "09:30" → 570 ("24:00" is the end of the day, 1440). */
export function toMinute(clock: string): number {
  const [hours = 0, minutes = 0] = clock.split(":").map(Number);
  return hours * 60 + minutes;
}

/** 570 → "09:30" */
export function toClock(minute: number): string {
  const hours = String(Math.floor(minute / 60)).padStart(2, "0");
  return `${hours}:${String(minute % 60).padStart(2, "0")}`;
}

const WEEKDAYS: Record<string, Weekday> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

// One for each time zone: a calendar month reads hundreds of instants, and making one is slow.
const formats = new Map<string, Intl.DateTimeFormat>();

function formatIn(timeZone: string): Intl.DateTimeFormat {
  let format = formats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "numeric",
      day: "numeric",
      weekday: "short",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    });
    formats.set(timeZone, format);
  }
  return format;
}

/** The date, weekday and minute of `now` in the time zone. */
export function zonedNow(now: Date, timeZone: string): ZonedNow {
  const parts = formatIn(timeZone).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return {
    today: { year: Number(part("year")), month: Number(part("month")), day: Number(part("day")) },
    weekday: WEEKDAYS[part("weekday")] ?? 0,
    minute: (Number(part("hour")) % 24) * 60 + Number(part("minute")),
  };
}

/** The day as a Date at noon UTC: format it with `timeZone: "UTC"` to show that same day. */
export function dayAsDate({ year, month, day }: CalendarDay): Date {
  return new Date(Date.UTC(year, month - 1, day, 12));
}

export function addDays(day: CalendarDay, count: number): CalendarDay {
  const date = dayAsDate(day);
  date.setUTCDate(date.getUTCDate() + count);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
}

export function weekdayOf(day: CalendarDay): Weekday {
  return dayAsDate(day).getUTCDay() as Weekday;
}

/** Days from `from` to `to` (negative when `to` is earlier). */
export function daysBetween(from: CalendarDay, to: CalendarDay): number {
  return Math.round(
    (dayAsDate(to).getTime() - dayAsDate(from).getTime()) / (DAY_MINUTES * MINUTE_MS),
  );
}

export const sameDay = (a: CalendarDay, b: CalendarDay) => daysBetween(a, b) === 0;

/**
 * The next day a weekly lesson falls on: today while it has not ended yet, otherwise the next
 * time that weekday comes; never before its first lesson (`startsOn`, the date the parent picked).
 */
export function nextLessonDay(
  lesson: { weekday: Weekday; end: string; startsOn?: string | null },
  now: ZonedNow,
): CalendarDay {
  let ahead = (lesson.weekday - now.weekday + 7) % 7;
  if (ahead === 0 && toMinute(lesson.end) <= now.minute) ahead = 7;
  const next = addDays(now.today, ahead);
  if (!lesson.startsOn) return next;
  const [year = 0, month = 1, day = 1] = lesson.startsOn.split("-").map(Number);
  const first = { year, month, day };
  return daysBetween(next, first) > 0 ? first : next;
}

/** The instant, in milliseconds, of a day and minute in the time zone. */
export function instantOf(day: CalendarDay, minute: number, timeZone: string): number {
  const wall = Date.UTC(day.year, day.month - 1, day.day, 0, minute);
  const offsetAt = (instant: number) => {
    const { today, minute: at } = zonedNow(new Date(instant), timeZone);
    return Date.UTC(today.year, today.month - 1, today.day, 0, at) - instant;
  };
  // Read again at the first answer: the clocks may change between the two.
  return wall - offsetAt(wall - offsetAt(wall));
}

export const isoDay = ({ year, month, day }: CalendarDay) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/**
 * The times a child can book with a teacher on one of the family's days, earliest first and still
 * ahead. The slots repeat every week at the teacher's hour, so one can be on another day for the
 * family, and its hour moves when the clocks change in one country only.
 */
export function freeTimesOn(teacher: Openings, day: CalendarDay, now: Date): FreeTime[] {
  const { timeZone, familyTimeZone, freeSlots } = teacher;
  const from = instantOf(day, 0, familyTimeZone);
  const to = instantOf(addDays(day, 1), 0, familyTimeZone);
  if (to <= now.getTime()) return [];

  const times: FreeTime[] = [];
  // The teacher's days that share hours with the family's day
  const last = zonedNow(new Date(to - 1), timeZone).today;
  let date = zonedNow(new Date(from), timeZone).today;
  for (; daysBetween(date, last) >= 0; date = addDays(date, 1)) {
    const weekday = weekdayOf(date);
    for (const slot of freeSlots) {
      if (slot.weekday !== weekday) continue;
      const at =
        slot.date === isoDay(date)
          ? Date.parse(slot.startsAt)
          : instantOf(date, toMinute(slot.start), timeZone);
      if (at < from || at >= to || at <= now.getTime()) continue;
      times.push({
        day,
        start: zonedNow(new Date(at), familyTimeZone).minute,
        at,
        slot: { weekday, start: slot.start },
      });
    }
  }
  return times.sort((a, b) => a.at - b.at);
}

/** How far ahead a parent can pick the first lesson, as the API allows (BOOK_AHEAD_DAYS). */
export const BOOK_AHEAD_DAYS = 90;

const HOUR_MS = 60 * MINUTE_MS;

/**
 * The hours a parent can ask for on one of the family's days (Pick another time): every whole hour
 * still ahead, as the API takes it, except those in which the teacher is busy (a lesson takes the
 * whole hour from its start). They are whole hours on the teacher's clock, like the teacher's free
 * times, so a family half an hour away reads 4:30. The teacher accepts or declines the time.
 */
export function hoursOn(teacher: Openings, busy: FreeTime[], day: CalendarDay, now: Date) {
  const { timeZone, familyTimeZone } = teacher;
  const from = instantOf(day, 0, familyTimeZone);
  const to = instantOf(addDays(day, 1), 0, familyTimeZone);
  const past = zonedNow(new Date(from), timeZone).minute % 60;

  const hours: FreeTime[] = [];
  for (let at = from + ((60 - past) % 60) * MINUTE_MS; at < to; at += HOUR_MS) {
    if (at <= now.getTime() || busy.some((time) => Math.abs(time.at - at) < HOUR_MS)) continue;
    const there = zonedNow(new Date(at), timeZone);
    hours.push({
      day,
      start: zonedNow(new Date(at), familyTimeZone).minute,
      at,
      slot: { weekday: there.weekday, start: toClock(there.minute) },
    });
  }
  return hours;
}

/** The teacher's soonest free time from now, within the coming week. */
export function soonestFree(teacher: Openings, now: Date): FreeTime | undefined {
  const { today } = zonedNow(now, teacher.familyTimeZone);
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const [time] = freeTimesOn(teacher, addDays(today, ahead), now);
    if (time) return time;
  }
  return undefined;
}

/** How long from now until a slot starts, in minutes, to sort by "soonest". */
export function minutesUntil(slot: DaySlot, now: ZonedNow): number {
  return daysBetween(now.today, slot.day) * DAY_MINUTES + slot.start - now.minute;
}

export const firstOfMonth = (day: CalendarDay): CalendarDay => ({ ...day, day: 1 });

/** The first day of the month before or after. */
export function nextMonth(month: CalendarDay, step: 1 | -1): CalendarDay {
  const index = month.year * 12 + month.month - 1 + step;
  return { year: Math.floor(index / 12), month: (index % 12) + 1, day: 1 };
}

/**
 * The month's days as weeks, with empty places before the 1st and after the last. Weeks start on
 * Monday, or on the weekday given (0 = Sunday).
 */
export function monthWeeks(
  month: CalendarDay,
  startsOn: Weekday = 1,
): (CalendarDay | undefined)[][] {
  const first = firstOfMonth(month);
  const length = daysBetween(first, nextMonth(first, 1));
  const cells: (CalendarDay | undefined)[] = [
    ...Array.from({ length: (weekdayOf(first) - startsOn + 7) % 7 }, () => undefined),
    ...Array.from({ length }, (_, index) => addDays(first, index)),
  ];
  while (cells.length % 7 !== 0) cells.push(undefined);
  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}
