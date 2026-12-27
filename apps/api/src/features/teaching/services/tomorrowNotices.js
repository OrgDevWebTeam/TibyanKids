import Booking from "../models/Booking.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupSession from "../models/GroupSession.js";
import Notification from "../../accounts/models/Notification.js";
import User from "../../accounts/models/User.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { assignedChildFor, bookedChildFor } from "./assignedChild.js";
import { lessonWindow, sessionWindow } from "./lessonRoom.js";
import { teacherZones } from "./teacherZone.js";
import { tellOnce, dayAndTime, shortDayAndTime } from "./teacherNotices.js";

const DAY_MS = 24 * 60 * 60 * 1000;

const EVERY_MS = 5 * 60 * 1000;

/** Whether the teacher's account is open. */
const activeTeacher = (id) => User.exists({ _id: id, role: "teacher", status: "active" });

// What the teacher still has to do before a lesson without a link
const addLink = (meetingUrl) =>
  meetingUrl ? { en: "", ar: "" } : { en: " Add the Meet link.", ar: " أضف رابط Meet." };

/** Due from 24 hours before the start, and only while the lesson is still tomorrow there. */
const isTomorrow = (startsAt, timeZone, now) =>
  startsAt.getTime() - now.getTime() <= DAY_MS &&
  dayOf(startsAt, timeZone) === addDays(dayOf(now, timeZone), 1);

/** The weekly lessons that are tomorrow, each with its key and what is needed to tell about it. */
async function lessonsTomorrow(now) {
  // A time zone can be a day ahead of UTC or behind it
  const today = now.getUTCDay();
  const bookings = await Booking.find({
    status: "active",
    approval: { $ne: "pending" },
    weekday: { $in: [6, 0, 1, 2].map((days) => (today + days) % 7) },
  }).lean();
  const zoneOf = await teacherZones(bookings.map((booking) => booking.teacherId));
  return bookings.flatMap((booking) => {
    const timeZone = zoneOf(booking.teacherId);
    const { startsAt } = lessonWindow(booking, now);
    if (!isTomorrow(startsAt, timeZone, now)) return [];
    return {
      id: booking._id,
      teacherId: booking.teacherId,
      reminderKey: `tomorrow:${booking._id}:${startsAt.toISOString()}`,
      async notice() {
        // Only a lesson that will happen: the same teacher, and a child with consent
        const found = booking.assignmentId
          ? await assignedChildFor(booking.teacherId, booking.childId)
          : await bookedChildFor(booking.teacherId, booking);
        if (!found) return null;
        if (booking.assignmentId && !found.assignment?._id.equals(booking.assignmentId))
          return null;
        if (!(await ConsentRecord.hasActiveConsent(booking.childId))) return null;
        const when = dayAndTime(startsAt, timeZone);
        const short = shortDayAndTime(startsAt, timeZone);
        const link = addLink(booking.meetingUrl);
        return {
          familyId: booking.familyId,
          childId: booking.childId,
          bookingId: booking._id,
          title: {
            en: `Tomorrow: your lesson with ${found.child.name}, ${when.en}.${link.en}`,
            ar: `غدًا: درسك مع ${found.child.name}، ${when.ar}.${link.ar}`,
          },
          details: {
            en: `${found.child.name} · ${short.en}.`,
            ar: `${found.child.name} · ${short.ar}.`,
          },
        };
      },
    };
  });
}

/** The same for the group sessions. */
async function groupsTomorrow(now) {
  const sessions = await GroupSession.find({
    status: "active",
    startsAt: { $gt: now, $lte: new Date(now.getTime() + DAY_MS) },
  }).lean();
  const zoneOf = await teacherZones(sessions.map((session) => session.teacherId));
  return sessions.flatMap((session) => {
    const timeZone = zoneOf(session.teacherId);
    const { startsAt } = sessionWindow(session, now);
    if (!isTomorrow(startsAt, timeZone, now)) return [];
    return {
      id: session._id,
      teacherId: session.teacherId,
      reminderKey: `tomorrow:${session._id}`,
      async notice() {
        // Nobody is coming yet: looked at again in the next run
        if (!(await GroupEnrollment.exists({ sessionId: session._id, status: "active" }))) {
          return null;
        }
        const when = dayAndTime(startsAt, timeZone);
        const link = addLink(session.meetingUrl);
        return {
          groupSessionId: session._id,
          title: {
            en: `Tomorrow: your group session "${session.title}", ${when.en}.${link.en}`,
            ar: `غدًا: جلسة المجموعة "${session.title}"، ${when.ar}.${link.ar}`,
          },
        };
      },
    };
  });
}

/** Tells every teacher about their sessions of tomorrow, once. Gives back how many were told. */
export async function tellTomorrowsLessons(now = new Date()) {
  const due = [...(await lessonsTomorrow(now)), ...(await groupsTomorrow(now))];
  // A lesson is due for up to a day, so the ones already told are left out with one query
  const told = new Set(
    await Notification.distinct("reminderKey", {
      userId: { $in: due.map(({ teacherId }) => teacherId) },
      reminderKey: { $in: due.map(({ reminderKey }) => reminderKey) },
    }),
  );
  let sent = 0;
  for (const { id, teacherId, reminderKey, notice } of due) {
    if (told.has(reminderKey)) continue;
    try {
      const about = (await activeTeacher(teacherId)) && (await notice());
      if (!about) continue;
      sent += await tellOnce({ type: "lesson_tomorrow", userId: teacherId, reminderKey, ...about });
    } catch (error) {
      // Ids only in the log
      console.error(`Notice for tomorrow's lesson ${id} failed: ${error.message}`);
    }
  }
  return sent;
}

/** One run of the job; an error is only logged. */
async function runSafely() {
  try {
    await tellTomorrowsLessons();
  } catch (error) {
    console.error(`Notices for tomorrow's lessons failed: ${error.message}`);
  }
}

/** Runs the job now and then. */
export function startTomorrowNotices() {
  runSafely();
  setInterval(runSafely, EVERY_MS).unref();
}
