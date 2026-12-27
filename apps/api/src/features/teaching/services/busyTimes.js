// Whether a teacher or a child already has a lesson at some time: a weekly booking or a group
// session. Used when a group session is planned or joined.
import Booking from "../models/Booking.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupSession from "../models/GroupSession.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { isSkipped, lessonTimes } from "./lessonRoom.js";
import config from "../../../shared/settings/env.js";

const MINUTE_MS = 60 * 1000;

/** True when a lesson of this weekly booking shares at least one minute with [startsAt, endsAt). */
function lessonOverlaps(booking, { startsAt, endsAt }) {
  // A lesson ends by midnight, so only the days the time itself touches matter
  const last = dayOf(endsAt, booking.timeZone);
  for (let day = dayOf(startsAt, booking.timeZone); day <= last; day = addDays(day, 1)) {
    if (weekdayOf(day) !== booking.weekday || isSkipped(booking, day)) continue;
    const lesson = lessonTimes(booking, day);
    // The teacher is busy for the lesson's whole slot, not only the live minutes
    const slotEnds = new Date(
      lesson.startsAt.getTime() + Math.max(booking.minutes, config.bookingMinutes) * MINUTE_MS,
    );
    const busyUntil = lesson.closesAt > slotEnds ? lesson.closesAt : slotEnds;
    if (lesson.startsAt < endsAt && startsAt < busyUntil) return true;
  }
  return false;
}

/** The filter for group sessions at this time. */
const sharesTime = ({ startsAt, endsAt }) => ({
  status: "active",
  startsAt: { $lt: endsAt },
  endsAt: { $gt: startsAt },
});

/** Whether the teacher has something at this time. */
export async function teacherIsBusy(teacherId, time) {
  if (await GroupSession.exists({ teacherId, ...sharesTime(time) })) return true;
  const bookings = await Booking.find({ teacherId, status: "active" }).lean();
  return bookings.some((booking) => lessonOverlaps(booking, time));
}

/** Whether the child has something at this time. */
export async function childIsBusy(childId, time) {
  const enrolled = await GroupEnrollment.distinct("sessionId", { childId, status: "active" });
  if (await GroupSession.exists({ _id: { $in: enrolled }, ...sharesTime(time) })) return true;
  const bookings = await Booking.find({ childId, status: "active" }).lean();
  return bookings.some((booking) => lessonOverlaps(booking, time));
}
