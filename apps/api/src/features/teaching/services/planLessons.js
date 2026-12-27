// A plan gives a number of one-to-one sessions a month, and a booking is a lesson every week. So the
// first ones of each month take place, and the rest are taken out of the booking's dates as
// skipped `by: "plan"`: everything that reads a booking (the room, the reminders, the teacher's
// week) already leaves skipped dates out. The weekly time stays the family's.
//
// - A month's lessons are counted for each child, or for the family together (a custom plan).
// - A lesson the parent or the teacher cancelled does not count, so a later one takes its place.
// - The plan the family has now decides, whenever the lesson was booked: without a plan there are only
//   the free one's sessions, and a bigger plan gives the dates back.
// - A child the plan has no place for (locked) has no lessons, and gets them back with the place.
// - A lesson that starts within a day is never changed, nor is one that is over.
import Booking from "../models/Booking.js";
import { childrenBeyond, limitsOfFamily } from "../../billing/services/planLimits.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { lessonTimes } from "./lessonRoom.js";

const EVERY_MS = 10 * 60 * 1000;
const SETTLED_MS = 24 * 60 * 60 * 1000;
// This month and the two after it. The job goes on from there long before they are over
const MONTHS = 3;

/** The month of a date. */
const monthOf = (date) => date.slice(0, 7);

/** The first day after the last month that is worked out. */
function endOf(day) {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1 + MONTHS, 1)).toISOString().slice(0, 10);
}

/** The dates of a booking from the start of this month on, leaving out the ones people cancelled. */
function datesOf(booking, now) {
  const today = dayOf(now, booking.timeZone);
  const since = booking.acceptedAt ?? booking.createdAt;
  const cancelled = new Set(
    booking.skipped.filter((skip) => skip.by !== "plan").map((skip) => skip.date),
  );
  const byPlan = new Set(
    booking.skipped.filter((skip) => skip.by === "plan").map((skip) => skip.date),
  );
  const dates = [];
  const end = endOf(today);
  for (let date = `${monthOf(today)}-01`; date < end; date = addDays(date, 1)) {
    if (weekdayOf(date) !== booking.weekday || cancelled.has(date)) continue;
    if (booking.startsOn && date < booking.startsOn) continue;
    const { startsAt } = lessonTimes(booking, date);
    if (startsAt < since || (booking.cancelledAt && startsAt >= booking.cancelledAt)) continue;
    dates.push({ booking, date, startsAt, skipped: byPlan.has(date) });
  }
  return dates;
}

/** Which dates the plan's monthly number takes away or gives back. */
export function planChanges(bookings, limit, now = new Date()) {
  const taken = new Map();
  const changes = [];
  const dates = bookings.flatMap((booking) => datesOf(booking, now));
  for (const lesson of dates.sort((a, b) => a.startsAt - b.startsAt)) {
    const { booking, date, startsAt, skipped } = lesson;
    const month = monthOf(date);
    const count = taken.get(month) ?? 0;
    const settled = startsAt.getTime() <= now.getTime() + SETTLED_MS;
    const skip = settled ? skipped : limit !== null && count >= limit;
    if (skip !== skipped) changes.push({ booking, date, skip });
    if (!skip) taken.set(month, count + 1);
  }
  return changes;
}

/** Brings the coming lessons of a family in line with its plan. */
export async function syncPlanLessons(familyId, now = new Date()) {
  const bookings = await Booking.find({
    familyId,
    approval: { $ne: "pending" },
    // One that ended this month used some of the month's sessions
    $or: [
      { status: "active" },
      { cancelledAt: { $gte: new Date(now.getTime() - 32 * SETTLED_MS) } },
    ],
  }).lean();
  if (!bookings.some((item) => item.status === "active")) return;
  const { oneToOne, shared, children } = await limitsOfFamily(familyId, now);
  const locked = await childrenBeyond(familyId, children);
  const isLocked = (booking) => locked.has(String(booking.childId));
  const open = bookings.filter((booking) => !isLocked(booking));
  const groups = shared
    ? [open]
    : [...Map.groupBy(open, (booking) => String(booking.childId)).values()];
  const changes = [
    ...groups.flatMap((group) => planChanges(group, oneToOne, now)),
    ...planChanges(bookings.filter(isLocked), 0, now),
  ];
  for (const { booking, date, skip } of changes) {
    // Only while nobody else changed the date
    await Booking.updateOne(
      skip
        ? { _id: booking._id, status: "active", "skipped.date": { $ne: date } }
        : { _id: booking._id, status: "active" },
      skip
        ? { $push: { skipped: { date, by: "plan", at: now } } }
        : { $pull: { skipped: { date, by: "plan" } } },
    );
  }
}

/** After a change of a booking. The change is saved whatever happens here: the job tries again. */
export async function syncPlanLessonsSafely(familyId) {
  try {
    await syncPlanLessons(familyId);
  } catch (error) {
    console.error(`Plan lessons of family ${familyId} failed: ${error.message}`);
  }
}

/** Fits every family's lessons to its plan. */
async function syncAllPlanLessons() {
  const families = await Booking.distinct("familyId", { status: "active" });
  for (const familyId of families) await syncPlanLessonsSafely(familyId);
}

/** Runs the job now and then, one run at a time. */
export function startPlanLessons() {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await syncAllPlanLessons();
    } catch (error) {
      console.error("The plan lessons job failed:", error.message);
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(run, EVERY_MS).unref();
}
