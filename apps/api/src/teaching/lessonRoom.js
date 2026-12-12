// When the Google Meet link of a lesson can be opened (BE-09, FE-08): for a weekly lesson from its
// booking, for a group session from its date. The link itself is given out only inside this window
// (src/controllers/lessonRoomController.js).
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { weekdayOf } from "../planner/planDay.js";

// The link is given this long before the lesson starts, when the reminder is sent
export const OPENS_EARLY_MINUTES = 15;

const MINUTE_MS = 60 * 1000;

/**
 * When the room of this booking is open around `now`: from 15 minutes before the lesson to its
 * end, on the booking's weekday in its time zone. `open` says whether `now` is inside; otherwise
 * `opensAt` is the next time it opens.
 */
export function lessonWindow(booking, now = new Date()) {
  const today = dayOf(now, booking.timeZone);
  // A lesson ends by midnight, so today's lesson is the earliest that can still be open; tomorrow's
  // may already be open before midnight (a lesson at 00:00)
  for (let offset = 0; offset <= 7; offset += 1) {
    const day = addDays(today, offset);
    if (weekdayOf(day) !== booking.weekday) continue;
    const startsAt = new Date(
      startOfDay(day, booking.timeZone).getTime() + booking.start * MINUTE_MS,
    );
    const opensAt = new Date(startsAt.getTime() - OPENS_EARLY_MINUTES * MINUTE_MS);
    const closesAt = new Date(startsAt.getTime() + booking.minutes * MINUTE_MS);
    if (now < closesAt) return { open: now >= opensAt, opensAt, startsAt, closesAt };
  }
  return null; // never reached: some day in the next week is the booking's weekday
}

/** The same for a group session, which happens once: null when it is over. */
export function sessionWindow({ startsAt, minutes }, now = new Date()) {
  const opensAt = new Date(startsAt.getTime() - OPENS_EARLY_MINUTES * MINUTE_MS);
  const closesAt = new Date(startsAt.getTime() + minutes * MINUTE_MS);
  return now < closesAt ? { open: now >= opensAt, opensAt, startsAt, closesAt } : null;
}
