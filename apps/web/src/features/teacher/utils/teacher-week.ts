import { type Booking, type TeachingWindow, type Weekday } from "@/shared/api/sessions-api";
import {
  type CalendarDay,
  type ZonedNow,
  addDays,
  minutesUntil,
  nextLessonDay,
  sameDay,
  toClock,
  toMinute,
  zonedNow,
} from "@/shared/utils/weekly-time";

// The teacher's week (FE-08, Figma "Teacher Dashboard", sections 2 and 3). The API keeps weekly
// hours as windows on the quarter hour; the grid shows whole hours, all 24 of the day, Monday first.
// Pure, so it is easy to test.

/** The grid's hours: the whole day, 12:00 AM to 11:00 PM (the design shows 8 AM to 7 PM). */
export const GRID_HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** Monday first, as the design's week. */
export const GRID_WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

/** A cell of the grid: "weekday:hour", such as "1:9" for Monday 9:00. */
export type Cell = `${Weekday}:${number}`;
export const cellOf = (weekday: Weekday, hour: number): Cell => `${weekday}:${hour}`;

/** The grid's hours a window covers completely. */
export function cellsOf(windows: TeachingWindow[]): Set<Cell> {
  const cells = new Set<Cell>();
  for (const window of windows) {
    const start = toMinute(window.start);
    const end = toMinute(window.end);
    for (const hour of GRID_HOURS) {
      if (start <= hour * 60 && (hour + 1) * 60 <= end) cells.add(cellOf(window.weekday, hour));
    }
  }
  return cells;
}

type Span = { weekday: Weekday; start: number; end: number };

/** Joins spans of the same day that touch or overlap. */
function merge(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.weekday - b.weekday || a.start - b.start);
  const merged: Span[] = [];
  for (const span of sorted) {
    const last = merged.at(-1);
    if (last && last.weekday === span.weekday && span.start <= last.end) {
      last.end = Math.max(last.end, span.end);
    } else {
      merged.push({ ...span });
    }
  }
  return merged;
}

/** The weekly hours to save: the grid's available hours, joined into windows. */
export function windowsFrom(cells: Set<Cell>): TeachingWindow[] {
  const spans: Span[] = [];
  for (const cell of cells) {
    const [weekday, hour] = cell.split(":").map(Number) as [Weekday, number];
    spans.push({ weekday, start: hour * 60, end: (hour + 1) * 60 });
  }
  return merge(spans).map(({ weekday, start, end }) => ({
    weekday,
    start: toClock(start),
    end: toClock(end),
  }));
}

/** The hours with a weekly lesson in them: they stay available and are locked. */
export function bookedCells<B extends Booking>(bookings: B[]): Map<Cell, B> {
  const cells = new Map<Cell, B>();
  for (const booking of bookings) {
    const start = toMinute(booking.start);
    const end = toMinute(booking.end);
    for (let hour = Math.floor(start / 60); hour * 60 < end; hour += 1) {
      // A lesson past midnight ends on the next day ("24:15")
      const weekday = ((booking.weekday + Math.floor(hour / 24)) % 7) as Weekday;
      cells.set(cellOf(weekday, hour % 24), booking);
    }
  }
  return cells;
}

const TOUCH_MS = 15 * 60_000;

/**
 * The hours of the week shown that a one-off session (a group session) touches: the teacher is busy
 * then, in that week only.
 */
export function oneOffCells<S extends { startsAt: string; endsAt: string }>(
  sessions: S[],
  days: CalendarDay[],
  timeZone: string,
): Map<Cell, S> {
  const cells = new Map<Cell, S>();
  for (const session of sessions) {
    const last = Date.parse(session.endsAt) - 1;
    for (let at = Date.parse(session.startsAt); ; at = Math.min(at + TOUCH_MS, last)) {
      const { today, weekday, minute } = zonedNow(new Date(at), timeZone);
      if (days.some((day) => sameDay(day, today))) {
        cells.set(cellOf(weekday, Math.floor(minute / 60)), session);
      }
      if (at >= last) break;
    }
  }
  return cells;
}

/** How many cells differ between two sets: the "N changes not saved yet" count. */
export function changesBetween(saved: Set<Cell>, edited: Set<Cell>): number {
  let count = 0;
  for (const cell of saved) if (!edited.has(cell)) count += 1;
  for (const cell of edited) if (!saved.has(cell)) count += 1;
  return count;
}

/** The days of this week, Monday first, as the grid's column headers. */
export function weekDays(today: CalendarDay, weekday: Weekday): CalendarDay[] {
  const monday = addDays(today, -((weekday + 6) % 7));
  return GRID_WEEKDAYS.map((_, index) => addDays(monday, index));
}

/** A weekly lesson on the next day it falls on. */
export type Occurrence<B extends Booking = Booking> = { booking: B; day: CalendarDay };

/** The days with lessons in the coming week, soonest first, each with its lessons by time. */
export type LessonDay<B extends Booking = Booking> = { day: CalendarDay; lessons: Occurrence<B>[] };

/**
 * Each weekly lesson on the next day it falls on (today while it has not ended yet), soonest
 * first, grouped by day. A weekly lesson falls once in any 7 days, so this is the coming week.
 */
export function upcomingDays<B extends Booking>(bookings: B[], now: ZonedNow): LessonDay<B>[] {
  const occurrences = bookings
    .map((booking) => {
      const day = nextLessonDay(booking, now);
      const until = minutesUntil(
        { day, weekday: booking.weekday, start: toMinute(booking.start) },
        now,
      );
      return { booking, day, until };
    })
    .sort((a, b) => a.until - b.until);

  const days: LessonDay<B>[] = [];
  for (const { booking, day } of occurrences) {
    const last = days.at(-1);
    if (last && sameDay(last.day, day)) last.lessons.push({ booking, day });
    else days.push({ day, lessons: [{ booking, day }] });
  }
  return days;
}
