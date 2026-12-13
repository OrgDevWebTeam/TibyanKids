// Tells the parent and the teacher 15 minutes before a weekly lesson or a group session (FR-NOT-001).
// It runs every minute. The link is never in the notification: the app asks for it when the person
// joins, so access is checked again and written down. An email waits for a mail provider (BE-20).
import Booking from "../Models/Booking.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import Family from "../Models/Family.js";
import GroupEnrollment from "../Models/GroupEnrollment.js";
import GroupSession from "../Models/GroupSession.js";
import Notification from "../Models/Notification.js";
import User from "../Models/User.js";
import { assignedChildFor } from "./assignedChild.js";
import { OPENS_EARLY_MINUTES, lessonWindow, sessionWindow } from "./lessonRoom.js";

const MINUTE_MS = 60 * 1000;

const isDue = (window, now) => Boolean(window?.open) && now < window.startsAt;

/** Reminds one person once. A second run, or a second server, finds the reminder already there. */
async function remind(notice) {
  try {
    await Notification.create({ type: "lesson_starting", ...notice });
    return 1;
  } catch (error) {
    if (error.code === 11000) return 0;
    throw error;
  }
}

/** The child and the parent to tell, or null when this lesson will not happen. */
async function familyOf({ teacherId, childId, assignmentId }) {
  const found = await assignedChildFor(teacherId, childId);
  if (!found || !found.assignment._id.equals(assignmentId)) return null;
  if (!(await ConsentRecord.hasActiveConsent(childId))) return null;
  const family = await Family.findById(found.child.familyId).select("parentId").lean();
  return family && { child: found.child, parentId: family.parentId };
}

const teacherIsActive = (id) => User.exists({ _id: id, role: "teacher", status: "active" });

// What the teacher still has to do before the lesson
const addLink = (meetingUrl) =>
  meetingUrl ? { en: "", ar: "" } : { en: " Add the Meet link now.", ar: " أضف رابط Meet الآن." };

const parentTitle = (child) => ({
  en: `${child.name}'s lesson starts soon. Open it to join.`,
  ar: `درس ${child.name} سيبدأ قريبًا. افتحه للانضمام.`,
});

async function remindBooking(booking, window) {
  if (!(await teacherIsActive(booking.teacherId))) return 0;
  const found = await familyOf(booking);
  if (!found) return 0;

  const about = {
    familyId: booking.familyId,
    childId: booking.childId,
    bookingId: booking._id,
    reminderKey: `${booking._id}:${window.startsAt.toISOString()}`,
  };
  const link = addLink(booking.meetingUrl);
  const parent = await remind({
    ...about,
    userId: found.parentId,
    title: parentTitle(found.child),
  });
  const teacher = await remind({
    ...about,
    userId: booking.teacherId,
    title: {
      en: `Your lesson with ${found.child.name} starts soon.${link.en}`,
      ar: `درسك مع ${found.child.name} سيبدأ قريبًا.${link.ar}`,
    },
  });
  return parent + teacher;
}

async function remindGroup(session) {
  if (!(await teacherIsActive(session.teacherId))) return 0;
  const seats = await GroupEnrollment.find({ sessionId: session._id, status: "active" }).lean();
  // Nobody is coming: nobody to remind
  if (seats.length === 0) return 0;

  let sent = 0;
  for (const seat of seats) {
    const found = await familyOf({ ...seat, teacherId: session.teacherId });
    if (!found) continue;
    sent += await remind({
      userId: found.parentId,
      familyId: seat.familyId,
      childId: seat.childId,
      groupSessionId: session._id,
      // Two children of one family can be in the same session: one reminder for each
      reminderKey: `${session._id}:${seat.childId}`,
      title: parentTitle(found.child),
    });
  }
  const link = addLink(session.meetingUrl);
  sent += await remind({
    userId: session.teacherId,
    groupSessionId: session._id,
    reminderKey: String(session._id),
    title: {
      en: `Your group session "${session.title}" starts soon.${link.en}`,
      ar: `جلسة المجموعة "${session.title}" ستبدأ قريبًا.${link.ar}`,
    },
  });
  return sent;
}

/** Sends every reminder that is due and was not sent yet. Gives back how many were sent. */
export async function sendLessonReminders(now = new Date()) {
  const soon = new Date(now.getTime() + OPENS_EARLY_MINUTES * MINUTE_MS);
  // A time zone can be a day ahead of UTC or behind it, so the days around today are enough
  const today = now.getUTCDay();
  const bookings = await Booking.find({
    status: "active",
    weekday: { $in: [(today + 6) % 7, today, (today + 1) % 7] },
  }).lean();
  const sessions = await GroupSession.find({
    status: "active",
    startsAt: { $gt: now, $lte: soon },
  }).lean();

  let sent = 0;
  for (const [lesson, window, send] of [
    ...bookings.map((booking) => [booking, lessonWindow(booking, now), remindBooking]),
    ...sessions.map((session) => [session, sessionWindow(session, now), remindGroup]),
  ]) {
    if (!isDue(window, now)) continue;
    try {
      sent += await send(lesson, window);
    } catch (error) {
      // Ids only in the log
      console.error(`Reminder for lesson ${lesson._id} failed: ${error.message}`);
    }
  }
  return sent;
}

async function runSafely() {
  try {
    await sendLessonReminders();
  } catch (error) {
    console.error(`Lesson reminders failed: ${error.message}`);
  }
}

export function startLessonReminders() {
  runSafely();
  setInterval(runSafely, MINUTE_MS).unref();
}
