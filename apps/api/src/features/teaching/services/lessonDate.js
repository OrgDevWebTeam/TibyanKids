// The :date of a weekly lesson in an address, such as /bookings/:bookingId/lessons/2026-12-16/cancel
import AppError from "../../../shared/AppError.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { lessonDateSchema } from "../validation/teacherValidation.js";
import { isSkipped, lessonTimes } from "./lessonRoom.js";

// How far ahead one lesson can be changed
export const MAX_DAYS_AHEAD = 56;

/** The date and start of this booking's lesson on that day. Refuses a day without one. */
export function lessonOn(value, booking, now) {
  const parsed = lessonDateSchema.safeParse(value);
  if (!parsed.success) throw new AppError(400, "The date must look like 2026-12-01");
  const date = parsed.data;

  if (weekdayOf(date) !== booking.weekday) {
    throw new AppError(400, "There is no lesson on this day");
  }
  if (date > addDays(dayOf(now, booking.timeZone), MAX_DAYS_AHEAD)) {
    throw new AppError(400, `The date can be up to ${MAX_DAYS_AHEAD} days ahead`);
  }
  // Before the first lesson the parent picked
  if (booking.startsOn && date < booking.startsOn) {
    throw new AppError(404, "There is no lesson on this day");
  }
  if (isSkipped(booking, date)) throw new AppError(409, "This lesson is already cancelled");
  return { date, startsAt: lessonTimes(booking, date).startsAt };
}
