// The past lessons of a weekly booking (FE-08), worked out from the booking itself: a booking is
// "every <weekday> at <start> for <minutes>", from when it was made until it is cancelled. No
// lesson is stored, so nothing new is kept about a child.
import { addDays } from "../summaries/days.js";
import { weekdayOf } from "../planner/planDay.js";
import { isSkipped, lessonTimes } from "./lessonRoom.js";

/**
 * The lessons of `booking` on the days `from` to `to` (YYYY-MM-DD, both included) that ended
 * before `now`, oldest first. Each one: { date, startsAt, opensAt, endsAt }.
 * A lesson counts only if the booking existed when it started and was not cancelled by then, and
 * neither was that date alone.
 */
export function pastLessons(booking, { from, to, now = new Date() }) {
  const lessons = [];

  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (weekdayOf(day) !== booking.weekday || isSkipped(booking, day)) continue;

    // The room opens a little early, so a join just before the start still counts
    const { opensAt, startsAt, closesAt: endsAt } = lessonTimes(booking, day);

    const booked = booking.createdAt <= startsAt;
    const over = endsAt <= now;
    const notCancelled = !booking.cancelledAt || startsAt < booking.cancelledAt;
    if (!booked || !over || !notCancelled) continue;

    lessons.push({ date: day, startsAt, opensAt, endsAt });
  }

  return lessons;
}
