// Whether a teacher or a child already has a lesson at some time: a weekly booking or a group
// session. Used when a group session is planned or joined.
import Booking from "../Models/Booking.js";
import GroupEnrollment from "../Models/GroupEnrollment.js";
import GroupSession from "../Models/GroupSession.js";
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { weekdayOf } from "../planner/planDay.js";

const MINUTE_MS = 60 * 1000;

/** True when a lesson of this weekly booking shares at least one minute with [startsAt, endsAt). */
export function lessonOverlaps(booking, { startsAt, endsAt }) {
  // A lesson ends by midnight, so only the days the time itself touches matter
  const last = dayOf(endsAt, booking.timeZone);
  for (let day = dayOf(startsAt, booking.timeZone); day <= last; day = addDays(day, 1)) {
    if (weekdayOf(day) !== booking.weekday) continue;
    const from = startOfDay(day, booking.timeZone).getTime() + booking.start * MINUTE_MS;
    if (from < endsAt.getTime() && startsAt.getTime() < from + booking.minutes * MINUTE_MS) {
      return true;
    }
  }
  return false;
}

const sharesTime = ({ startsAt, endsAt }) => ({
  status: "active",
  startsAt: { $lt: endsAt },
  endsAt: { $gt: startsAt },
});

export async function teacherIsBusy(teacherId, time) {
  if (await GroupSession.exists({ teacherId, ...sharesTime(time) })) return true;
  const bookings = await Booking.find({ teacherId, status: "active" }).lean();
  return bookings.some((booking) => lessonOverlaps(booking, time));
}

export async function childIsBusy(childId, time) {
  const enrolled = await GroupEnrollment.distinct("sessionId", { childId, status: "active" });
  if (await GroupSession.exists({ _id: { $in: enrolled }, ...sharesTime(time) })) return true;
  const bookings = await Booking.find({ childId, status: "active" }).lean();
  return bookings.some((booking) => lessonOverlaps(booking, time));
}
