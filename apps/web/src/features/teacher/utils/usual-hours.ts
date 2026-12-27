import { type TeachingWindow, type Weekday } from "@/shared/api/sessions-api";
import { type Cell, GRID_HOURS, GRID_WEEKDAYS, cellOf } from "./teacher-week";
import { toMinute } from "@/shared/utils/weekly-time";

// Availability's "Your usual hours" card and booked session sheet (Figma "Teacher Dashboard",
// sections 2 and 2b). Pure, so it is easy to test.

/** Usual hours: one start and end (minutes from midnight) on some days. */
export type UsualHours = { from: number; to: number; days: Weekday[] };

/** The card's first choice when nothing is saved yet (the design's Empty frame: 9 to 5, Mon–Thu). */
export const DEFAULT_USUAL: UsualHours = { from: 9 * 60, to: 17 * 60, days: [1, 2, 3, 4] };

/** From: each hour of the grid. To: each hour after it, up to midnight. */
export const FROM_HOURS = GRID_HOURS.map((hour) => hour * 60);
export const TO_HOURS = GRID_HOURS.map((hour) => (hour + 1) * 60);

/**
 * The usual hours the saved weekly hours show: the start and end that most days share, and those
 * days, Monday first. Null without hours. The API keeps no usual hours of its own, so the folded
 * card reads them from what is saved.
 */
export function usualHoursOf(windows: TeachingWindow[]): UsualHours | null {
  const days = new Map<string, Set<Weekday>>();
  for (const window of windows) {
    const key = `${toMinute(window.start)}-${toMinute(window.end)}`;
    days.set(key, (days.get(key) ?? new Set()).add(window.weekday));
  }
  let best: { from: number; to: number; days: Set<Weekday> } | null = null;
  for (const [key, set] of days) {
    const [from = 0, to = 0] = key.split("-").map(Number);
    const better =
      !best || set.size > best.days.size || (set.size === best.days.size && from < best.from);
    if (better) best = { from, to, days: set };
  }
  if (!best) return null;
  const chosen = best.days;
  return { from: best.from, to: best.to, days: GRID_WEEKDAYS.filter((day) => chosen.has(day)) };
}

/** The hours To may take after From: only later ones, so the range is never empty. */
export const toChoices = (from: number) => TO_HOURS.filter((minute) => minute > from);

/** Keeps To after From when From moves past it: one hour later, midnight at the latest. */
export function keepOrder(from: number, to: number): number {
  return to > from ? to : Math.min(from + 60, 24 * 60);
}

/**
 * The grid after applying usual hours: on each chosen day, the hours inside the range are available
 * and the others are off. A booked hour stays available; the lessons whose hours fell outside the
 * range come back, so the page can ask about them (Remove a booked hour?).
 */
export function applyUsualHours<B extends { id: string }>(
  edited: ReadonlySet<Cell>,
  booked: ReadonlyMap<Cell, B>,
  usual: UsualHours,
): { cells: Set<Cell>; outside: B[] } {
  const cells = new Set(edited);
  const outside = new Map<string, B>();
  for (const day of usual.days) {
    for (const hour of GRID_HOURS) {
      const cell = cellOf(day, hour);
      const inside = usual.from <= hour * 60 && (hour + 1) * 60 <= usual.to;
      const lesson = booked.get(cell);
      if (inside) cells.add(cell);
      else if (lesson) outside.set(lesson.id, lesson);
      else cells.delete(cell);
    }
  }
  return { cells, outside: [...outside.values()] };
}

const MEET = /^(?:https?:\/\/)?meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})\/?$/i;

/**
 * The Google Meet link the API takes ("https://meet.google.com/abc-defg-hij") from what the teacher
 * typed, with or without "https://", as the design's example writes it. Null for anything else.
 */
export function toMeetUrl(text: string): string | null {
  const code = MEET.exec(text.trim())?.[1];
  return code ? `https://meet.google.com/${code.toLowerCase()}` : null;
}

/** "meet.google.com/abc-defg-hij": a saved link as the sheet's box shows it. */
export const meetText = (url: string) => url.replace(/^https:\/\//, "");

/** "abc-defg-hij": the meeting code a booked hour shows. */
export const meetCode = (url: string) => url.split("/").at(-1) ?? "";
