// When the Google Meet link of a lesson can be opened (BE-09, FE-08): for a weekly lesson from its
// booking, for a group session from its date. The link itself is given out only inside this window
// (src/controllers/lessonRoomController.js).
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { weekdayOf } from "../planner/planDay.js";

// The link is given this long before the lesson starts, when the reminder is sent
export const OPENS_EARLY_MINUTES = 15;

const MINUTE_MS = 60 * 1000;

/** True when the lesson of this date was cancelled on its own. The weekly lesson goes on. */
export const isSkipped = (booking, date) =>
  (booking.skipped ?? []).some((skip) => skip.date === date);

/** What the lesson of this date is about: the teacher's topic, else the parent's, else null. */
export const topicOf = (booking, date) =>
  (booking.topics ?? []).find((item) => item.date === date)?.topic ?? booking.topic ?? null;

/** When the lesson of this date opens, starts and ends. The date must be one of its weekdays. */
export function lessonTimes(booking, date) {
  const startsAt = new Date(
    startOfDay(date, booking.timeZone).getTime() + booking.start * MINUTE_MS,
  );
  return {
    opensAt: new Date(startsAt.getTime() - OPENS_EARLY_MINUTES * MINUTE_MS),
    startsAt,
    closesAt: new Date(startsAt.getTime() + booking.minutes * MINUTE_MS),
  };
}

/**
 * The lesson of this booking that is on now or comes next, leaving out the cancelled dates: its
 * `date` and times. `open` says whether the room is open at `now`: from 15 minutes before the lesson
 * to its end.
 */
export function lessonWindow(booking, now = new Date()) {
  const today = dayOf(now, booking.timeZone);
  // A lesson ends by midnight, so today's lesson is the earliest that can still be open; tomorrow's
  // may already be open before midnight (a lesson at 00:00). Every cancelled date can push the next
  // lesson one week further.
  const lastOffset = 7 * ((booking.skipped ?? []).length + 1);
  for (let offset = 0; offset <= lastOffset; offset += 1) {
    const date = addDays(today, offset);
    if (weekdayOf(date) !== booking.weekday || isSkipped(booking, date)) continue;
    const times = lessonTimes(booking, date);
    if (now < times.closesAt) return { open: now >= times.opensAt, date, ...times };
  }
  return null; // never reached: some day in those weeks is a lesson
}

/** The same for a group session, which happens once: null when it is over. */
export function sessionWindow({ startsAt, minutes }, now = new Date()) {
  const opensAt = new Date(startsAt.getTime() - OPENS_EARLY_MINUTES * MINUTE_MS);
  const closesAt = new Date(startsAt.getTime() + minutes * MINUTE_MS);
  return now < closesAt ? { open: now >= opensAt, opensAt, startsAt, closesAt } : null;
}
