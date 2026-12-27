// The weekly slots a child could book with a teacher (FE-08), by the same rules as createBooking: a
// start on a multiple of the lesson length (Book; Pick another time takes any time), inside the teacher's hours, not taken by the teacher or
// the child, not during one of the teacher's group sessions, and not started yet.
import { addDays, dayOf, instantAt } from "../../../shared/days.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { DAY_MINUTES, fitsIn, toClock, weeklyClash } from "./weeklyTime.js";

const MINUTE_MS = 60 * 1000;

/**
 * Every slot inside the teacher's hours from now to a week ahead, each once with its next date,
 * soonest first, and whether it is free. `windows` and `timeZone`: the teacher's hours. `taken`: the
 * active bookings of the teacher and of the child ({ weekday, start } each, in `timeZone`). `blocked`: one-off
 * times the teacher is busy ({ startsAt, endsAt } instants, such as group sessions). `weekday`,
 * `start` and `date` are in the teacher's time zone; `startsAt` is the instant.
 */
export function weekSlots({ windows, timeZone, taken, blocked = [], minutes, now = new Date() }) {
  const seen = new Set();
  const today = dayOf(now, timeZone);
  const slots = [];

  // Today and the next 7 days: every weekday comes once, and today's slots come again next week
  // when they have already started today
  for (let offset = 0; offset <= 7; offset += 1) {
    const date = addDays(today, offset);
    const weekday = weekdayOf(date);

    for (let start = 0; start + minutes <= DAY_MINUTES; start += minutes) {
      const key = `${weekday}:${start}`;
      if (seen.has(key)) continue;
      if (!fitsIn(windows, { weekday, start, minutes })) continue;
      const startsAt = instantAt(date, start, timeZone);
      if (startsAt <= now) continue;
      seen.add(key);
      const endsAt = startsAt.getTime() + minutes * MINUTE_MS;
      const clash = blocked.some(
        (busy) => new Date(busy.startsAt).getTime() < endsAt && new Date(busy.endsAt) > startsAt,
      );
      slots.push({
        weekday,
        start: toClock(start),
        date,
        startsAt,
        // A lesson asked for at any time (Pick another time) takes the whole hour from its start
        free: !taken.some((lesson) => weeklyClash(lesson, { weekday, start }, minutes)) && !clash,
      });
    }
  }
  return slots;
}

const strip = ({ weekday, start, date, startsAt }) => ({ weekday, start, date, startsAt });

/** The free slots of the coming week, soonest first. */
export const freeSlots = (options) =>
  weekSlots(options)
    .filter((slot) => slot.free)
    .map(strip);

/** The slots inside the teacher's hours that are taken, so the parent sees them as busy. */
export const busySlots = (options) =>
  weekSlots(options)
    .filter((slot) => !slot.free)
    .map(strip);

/** The soonest free slot, or null when nothing is free. */
export const nextFreeSlot = (options) => freeSlots(options)[0] ?? null;
