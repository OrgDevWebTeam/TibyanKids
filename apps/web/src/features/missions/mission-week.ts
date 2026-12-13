import { type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { weekNumber } from "@/i18n/weeks";
import { type FamilyMission } from "./missions-api";

// Family Tasks' week switcher and its "This week" card (Figma "Parent Dashboard", section 2), on
// the device's calendar like the rest of the page (mission-day.ts). Pure, so it is easy to test.

/**
 * The first day of a family's week. The API counts its weeks (`?week=`, #167) from the day its
 * WEEK_STARTS_ON names, Sunday by default, so the page does too: the week the parent picks holds
 * exactly the missions the API sends. The design starts on Monday (open question for Ola); change
 * this with WEEK_STARTS_ON.
 */
export const WEEK_STARTS_ON = 0;

/** Midnight of the day `days` after `date`, on the device's calendar. */
function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** The day as YYYY-MM-DD on the device's calendar: the API's `week` value. */
export function dayKey(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** The first day of the week `offset` weeks from the one holding `now` (0: this week, -1: last). */
export function weekStart(now: Date, offset = 0): Date {
  const back = (now.getDay() - WEEK_STARTS_ON + 7) % 7;
  return addDays(now, offset * 7 - back);
}

/** The week's seven days, from its first. */
export function weekDays(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

/**
 * "Week 48 · 23–29 Nov", or "Week 49 · 30 Nov – 6 Dec" across two months, from the dictionary's
 * template ("Week {week} · {range}"). The number is the week's number in the year.
 */
export function weekLabel(locale: Locale, template: string, start: Date): string {
  const end = addDays(start, 6);
  const day = (date: Date) => formatDate(locale, date, { day: "numeric" });
  const month = (date: Date) => formatDate(locale, date, { month: "short" });
  const range =
    start.getMonth() === end.getMonth()
      ? `${day(start)}–${day(end)} ${month(end)}`
      : `${day(start)} ${month(start)} – ${day(end)} ${month(end)}`;
  return template
    .replace("{week}", formatNumber(locale, weekNumber(dayKey(start))))
    .replace("{range}", range);
}

/**
 * A day on the "This week" card: today (ringed, with how many of its missions are answered), a
 * day whose missions are all answered (a check), another day with missions (how many are
 * answered), or a day without missions, such as one still to come (a dash).
 */
export type WeekDay = {
  date: Date;
  state: "today" | "done" | "partial" | "none";
  done: number;
  total: number;
};

/** Each day of the week from `start`, by the day its missions were given. */
export function weekProgress(missions: FamilyMission[], start: Date, now: Date): WeekDay[] {
  const today = dayKey(now);
  return weekDays(start).map((date) => {
    const key = dayKey(date);
    const given = missions.filter((mission) => dayKey(new Date(mission.assignedAt)) === key);
    const done = given.filter((mission) => mission.status === "completed").length;
    const total = given.length;
    let state: WeekDay["state"] = "none";
    if (key === today) state = "today";
    else if (total > 0 && done === total) state = "done";
    else if (total > 0) state = "partial";
    return { date, state, done, total };
  });
}
