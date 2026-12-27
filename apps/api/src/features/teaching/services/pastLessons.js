// The past lessons of a weekly booking (FE-08), worked out from the booking itself: a booking is
// "every <weekday> at <start> for <minutes>", from when it was made until it is cancelled. No
// lesson is stored, so nothing new is kept about a child.
import { addDays } from "../../../shared/days.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { isSkipped, lessonTimes } from "./lessonRoom.js";

/**
 * The lessons of `booking` on the days `from` to `to` (YYYY-MM-DD, both included) that started by
 * `now`, the one that is on included, oldest first. Each one: { date, startsAt, opensAt, endsAt }.
 * A lesson counts only if the booking existed when it started and was not cancelled by then, and
 * neither was that date alone.
 */
export function startedLessons(booking, { from, to, now = new Date() }) {
  const lessons = [];

  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (weekdayOf(day) !== booking.weekday || isSkipped(booking, day)) continue;

    // The room opens a little early, so a join just before the start still counts
    const { opensAt, startsAt, closesAt: endsAt } = lessonTimes(booking, day);

    const booked = booking.createdAt <= startsAt;
    const notCancelled = !booking.cancelledAt || startsAt < booking.cancelledAt;
    if (!booked || startsAt > now || !notCancelled) continue;

    lessons.push({ date: day, startsAt, opensAt, endsAt });
  }

  return lessons;
}

/** Only those that are over. */
export const pastLessons = (booking, { from, to, now = new Date() }) =>
  startedLessons(booking, { from, to, now }).filter(({ endsAt }) => endsAt <= now);
