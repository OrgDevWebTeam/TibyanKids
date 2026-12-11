// The soonest weekly slot a child could book with a teacher (FE-08), by the same rules as
// createBooking: a start on a multiple of the lesson length, inside the teacher's hours, not taken
// by the teacher or the child, and not started yet.
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { weekdayOf } from "../planner/planDay.js";
import { DAY_MINUTES, fitsIn, toClock } from "./weeklyTime.js";

const MINUTE_MS = 60 * 1000;

/**
 * `windows` and `timeZone`: the teacher's hours. `taken`: the active bookings of the teacher and
 * of the child ({ weekday, start } each). Returns { weekday, start, date, startsAt } or null.
 */
export function nextFreeSlot({ windows, timeZone, taken, minutes, now = new Date() }) {
  const busy = new Set(taken.map(({ weekday, start }) => `${weekday}:${start}`));
  const today = dayOf(now, timeZone);

  // Today and the next 7 days: every weekday comes once, and today's slots come again next week
  // when they have already started today
  for (let offset = 0; offset <= 7; offset += 1) {
    const date = addDays(today, offset);
    const weekday = weekdayOf(date);
    const midnight = startOfDay(date, timeZone).getTime();

    for (let start = 0; start + minutes <= DAY_MINUTES; start += minutes) {
      if (busy.has(`${weekday}:${start}`)) continue;
      if (!fitsIn(windows, { weekday, start, minutes })) continue;
      const startsAt = new Date(midnight + start * MINUTE_MS);
      if (startsAt <= now) continue;
      return { weekday, start: toClock(start), date, startsAt };
    }
  }
  return null;
}
