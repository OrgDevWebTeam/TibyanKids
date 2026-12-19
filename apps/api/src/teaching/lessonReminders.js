// Tells the parent and the teacher 15 minutes before a weekly lesson or a group session (FR-NOT-001).
// It runs every minute. The link is never in the notification: the app asks for it when the person
// joins, so access is checked again and written down. The parent also gets an email, with the link
// (reminderEmails.js).
import Booking from "../Models/Booking.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import Family from "../Models/Family.js";
import GroupEnrollment from "../Models/GroupEnrollment.js";
import GroupSession from "../Models/GroupSession.js";
import Notification from "../Models/Notification.js";
import User from "../Models/User.js";
import { assignedChildFor, bookedChildFor } from "./assignedChild.js";
import { OPENS_EARLY_MINUTES, lessonWindow, sessionWindow, topicOf } from "./lessonRoom.js";
import { sendReminderEmails } from "./reminderEmails.js";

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
  // A booking from before the child was assigned to the teacher has no assignment yet
  const found = assignmentId
    ? await assignedChildFor(teacherId, childId)
    : await bookedChildFor(teacherId, { teacherId, childId });
  if (!found || (assignmentId && !found.assignment?._id.equals(assignmentId))) return null;
  if (!(await ConsentRecord.hasActiveConsent(childId))) return null;
  const family = await Family.findById(found.child.familyId).select("parentId timeZone").lean();
  return family && { child: found.child, parentId: family.parentId, family };
}

const activeTeacher = (id) =>
  User.findOne({ _id: id, role: "teacher", status: "active" }).select("name").lean();

// What the teacher still has to do before the lesson
const addLink = (meetingUrl) =>
  meetingUrl ? { en: "", ar: "" } : { en: " Add the Meet link now.", ar: " أضف رابط Meet الآن." };

const parentTitle = (child) => ({
  en: `${child.name}'s lesson starts soon. Open it to join.`,
  ar: `درس ${child.name} سيبدأ قريبًا. افتحه للانضمام.`,
});

async function remindBooking(booking, window, emails) {
  const owner = await activeTeacher(booking.teacherId);
  if (!owner) return 0;
  const found = await familyOf(booking);
  if (!found) return 0;

  const about = {
    familyId: booking.familyId,
    childId: booking.childId,
    bookingId: booking._id,
    reminderKey: `${booking._id}:${window.startsAt.toISOString()}`,
  };
  const link = addLink(booking.meetingUrl);
  const topic = topicOf(booking, window.date);
  const parent = await remind({
    ...about,
    userId: found.parentId,
    title: parentTitle(found.child),
  });
  emails.push({
    parentId: found.parentId,
    family: found.family,
    reminderKey: about.reminderKey,
    lesson: {
      teacherName: owner.name,
      startsAt: window.startsAt,
      minutes: booking.minutes,
      topic,
      meetingUrl: booking.meetingUrl,
    },
  });
  const teacher = await remind({
    ...about,
    userId: booking.teacherId,
    title: {
      en: `Your lesson with ${found.child.name} starts soon.${link.en}`,
      ar: `درسك مع ${found.child.name} سيبدأ قريبًا.${link.ar}`,
    },
    // The lesson's topic, when the teacher wrote one
    ...(topic && { details: { en: topic, ar: topic } }),
  });
  return parent + teacher;
}

async function remindGroup(session, _window, emails) {
  const owner = await activeTeacher(session.teacherId);
  if (!owner) return 0;
  const seats = await GroupEnrollment.find({ sessionId: session._id, status: "active" }).lean();
  // Nobody is coming: nobody to remind
  if (seats.length === 0) return 0;

  let sent = 0;
  for (const seat of seats) {
    const found = await familyOf({ ...seat, teacherId: session.teacherId });
    if (!found) continue;
    // Two children of one family can be in the same session: one reminder for each
    const reminderKey = `${session._id}:${seat.childId}`;
    sent += await remind({
      userId: found.parentId,
      familyId: seat.familyId,
      childId: seat.childId,
      groupSessionId: session._id,
      reminderKey,
      title: parentTitle(found.child),
    });
    emails.push({
      parentId: found.parentId,
      family: found.family,
      reminderKey,
      lesson: {
        teacherName: owner.name,
        startsAt: session.startsAt,
        minutes: session.minutes,
        topic: session.title,
        meetingUrl: session.meetingUrl,
      },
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

/**
 * Sends every reminder that is due and was not sent yet: first all of them in the app, then the
 * emails, so a slow email holds nobody's reminder. Gives back how many were sent in the app.
 */
export async function sendLessonReminders(now = new Date()) {
  const soon = new Date(now.getTime() + OPENS_EARLY_MINUTES * MINUTE_MS);
  // A time zone can be a day ahead of UTC or behind it, so the days around today are enough
  const today = now.getUTCDay();
  const bookings = await Booking.find({
    status: "active",
    approval: { $ne: "pending" },
    weekday: { $in: [(today + 6) % 7, today, (today + 1) % 7] },
  }).lean();
  const sessions = await GroupSession.find({
    status: "active",
    startsAt: { $gt: now, $lte: soon },
  }).lean();

  const emails = [];
  let sent = 0;
  for (const [lesson, window, send] of [
    ...bookings.map((booking) => [booking, lessonWindow(booking, now), remindBooking]),
    ...sessions.map((session) => [session, sessionWindow(session, now), remindGroup]),
  ]) {
    if (!isDue(window, now)) continue;
    try {
      sent += await send(lesson, window, emails);
    } catch (error) {
      // Ids only in the log
      console.error(`Reminder for lesson ${lesson._id} failed: ${error.message}`);
    }
  }
  await sendReminderEmails(emails, now);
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
