import { type Teacher, type Weekday } from "./sessions-api";

// Weekly lessons in days and hours (FE-09). The API keeps a lesson as a weekday and a start time in
// the family time zone, the same every week. The screens show the next date it falls on and the
// times a teacher is still free, so every calculation here happens in that time zone, never in the
// browser's own.

/** A calendar day in the family time zone. `month` is 1 to 12. */
export type CalendarDay = { year: number; month: number; day: number };

/** Where "now" is in the family time zone. */
export type ZonedNow = { today: CalendarDay; weekday: Weekday; minute: number };

/** A free start time on a given day: minutes after midnight. */
export type DaySlot = { day: CalendarDay; weekday: Weekday; start: number };

const DAY_MINUTES = 24 * 60;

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

/** The date, weekday and minute of `now` in the time zone. */
export function zonedNow(now: Date, timeZone: string): ZonedNow {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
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
  return Math.round((dayAsDate(to).getTime() - dayAsDate(from).getTime()) / (DAY_MINUTES * 60_000));
}

export const sameDay = (a: CalendarDay, b: CalendarDay) => daysBetween(a, b) === 0;

/**
 * The next day a weekly lesson falls on: today while it has not ended yet, otherwise the next
 * time that weekday comes.
 */
export function nextLessonDay(
  lesson: { weekday: Weekday; end: string },
  now: ZonedNow,
): CalendarDay {
  let ahead = (lesson.weekday - now.weekday + 7) % 7;
  if (ahead === 0 && toMinute(lesson.end) <= now.minute) ahead = 7;
  return addDays(now.today, ahead);
}

/**
 * The times a teacher can still start a lesson on a weekday: inside their hours, on a multiple of
 * the lesson's length from midnight (as the API requires), and not taken.
 */
export function freeStarts(teacher: Teacher, minutes: number, weekday: Weekday): number[] {
  const taken = new Set(
    teacher.taken.filter((slot) => slot.weekday === weekday).map((slot) => toMinute(slot.start)),
  );
  const starts = new Set<number>();
  for (const window of teacher.windows) {
    if (window.weekday !== weekday) continue;
    const end = toMinute(window.end);
    const first = Math.ceil(toMinute(window.start) / minutes) * minutes;
    for (let start = first; start + minutes <= end; start += minutes) {
      if (!taken.has(start)) starts.add(start);
    }
  }
  return [...starts].sort((a, b) => a - b);
}

/** A teacher's free times on a day: none before today, and only the times still ahead today. */
export function freeTimesOn(
  teacher: Teacher,
  minutes: number,
  day: CalendarDay,
  now: ZonedNow,
): number[] {
  const ahead = daysBetween(now.today, day);
  if (ahead < 0) return [];
  const starts = freeStarts(teacher, minutes, weekdayOf(day));
  return ahead === 0 ? starts.filter((start) => start > now.minute) : starts;
}

/** The teacher's soonest free time from now, within the coming week. */
export function soonestFree(teacher: Teacher, minutes: number, now: ZonedNow): DaySlot | undefined {
  for (let ahead = 0; ahead <= 7; ahead += 1) {
    const day = addDays(now.today, ahead);
    const [start] = freeTimesOn(teacher, minutes, day, now);
    if (start !== undefined) return { day, weekday: weekdayOf(day), start };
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
