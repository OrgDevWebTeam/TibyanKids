// Where a teacher is: the time zone of their weekly hours and of every time they read. The web app
// saves the device's zone (PATCH /teacher/settings), so it follows them. A weekly lesson keeps the
// zone it was booked in, so a move never changes when a family's lesson starts; what the teacher
// reads, and what is compared with another zone's times, is worked out here.
import TeacherAvailability from "../models/TeacherAvailability.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { addDays, clockAt, dayOf, instantAt, offsetAt } from "../../../shared/days.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { lessonWindow } from "./lessonRoom.js";
import { DAY_MINUTES } from "./weeklyTime.js";

const MINUTE_MS = 60 * 1000;
const WEEK_MINUTES = 7 * DAY_MINUTES;

/** Gives back `(teacherId) => time zone` for these teachers. */
export async function teacherZones(teacherIds) {
  const found = await TeacherAvailability.find({ teacherId: { $in: teacherIds } })
    .select("teacherId timeZone")
    .lean();
  const zones = new Map(found.map(({ teacherId, timeZone }) => [String(teacherId), timeZone]));
  return (teacherId) => zones.get(String(teacherId)) ?? settings.timeZone;
}

export const teacherZone = async (teacherId) => (await teacherZones([teacherId]))(teacherId);

/**
 * A weekly lesson ({ weekday, start, timeZone }) as its weekday and start in another time zone, by
 * the offsets of its coming date, to compare it with times of that zone.
 */
export function inZone(lesson, timeZone, now = new Date()) {
  if (lesson.timeZone === timeZone) return lesson;
  const today = dayOf(now, lesson.timeZone);
  const date = addDays(today, (lesson.weekday - weekdayOf(today) + 7) % 7);
  const there = clockAt(instantAt(date, lesson.start, lesson.timeZone), timeZone);
  return { ...lesson, weekday: weekdayOf(there.date), start: there.minute, timeZone };
}

/** The same for a booking the teacher reads: by its next lesson, with its first day there too. */
export function readIn(booking, timeZone, now = new Date()) {
  if (booking.timeZone === timeZone) return booking;
  const { startsAt } = lessonWindow(booking, now);
  const there = clockAt(startsAt, timeZone);
  return {
    weekday: weekdayOf(there.date),
    start: there.minute,
    timeZone,
    startsOn:
      booking.startsOn &&
      dayOf(instantAt(booking.startsOn, booking.start, booking.timeZone), timeZone),
  };
}

/** A span that may start on the day before or end on the day after, as a piece for each day. */
function pieces({ weekday, start, end }) {
  const from = (((weekday * DAY_MINUTES + start) % WEEK_MINUTES) + WEEK_MINUTES) % WEEK_MINUTES;
  const list = [];
  for (let at = from, left = end - start; left > 0;) {
    const minute = at % DAY_MINUTES;
    const length = Math.min(left, DAY_MINUTES - minute);
    list.push({
      weekday: Math.floor(at / DAY_MINUTES) % 7,
      start: minute,
      end: minute + length,
    });
    at += length;
    left -= length;
  }
  return list;
}

/** Whether the weekly hours cover a lesson, also one that crosses midnight in their zone. */
export const covers = (windows, { weekday, start, minutes }) =>
  pieces({ weekday, start, end: start + minutes }).every((piece) =>
    windows.some(
      (window) =>
        window.weekday === piece.weekday && window.start <= piece.start && piece.end <= window.end,
    ),
  );

/** The weekly hours at the same moments in another time zone, as it is `now`. */
export function moveWindows(windows, from, to, now = new Date()) {
  const shift = (offsetAt(now, to) - offsetAt(now, from)) / MINUTE_MS;
  const moved = windows
    .flatMap(({ weekday, start, end }) =>
      pieces({ weekday, start: start + shift, end: end + shift }),
    )
    .sort((a, b) => a.weekday - b.weekday || a.start - b.start);
  // Hours that were cut at the old midnight are one window again
  const joined = [];
  for (const piece of moved) {
    const last = joined.at(-1);
    if (last?.weekday === piece.weekday && last.end === piece.start) last.end = piece.end;
    else joined.push(piece);
  }
  return joined;
}

/** Saves where the teacher is. Their hours stay at the same moments, so no parent sees a change. */
export async function saveTeacherZone(teacherId, timeZone) {
  const found = await TeacherAvailability.findOne({ teacherId }).lean();
  if (!found) {
    await TeacherAvailability.updateOne(
      { teacherId },
      { $setOnInsert: { timeZone, windows: [] } },
      { upsert: true },
    );
    return;
  }
  if (found.timeZone === timeZone) return;
  // Only from what was read: two tabs at the same moment must not move the hours twice
  await TeacherAvailability.updateOne(
    { _id: found._id, timeZone: found.timeZone, updatedAt: found.updatedAt },
    { $set: { timeZone, windows: moveWindows(found.windows, found.timeZone, timeZone) } },
  );
}
