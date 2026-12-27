// Tells the parent and the teacher 15 minutes before a weekly lesson or a group session (FR-NOT-001),
// and the teacher again when it starts. The child's reminder is not here: the child's own pages read
// their lessons (apps/web, use-child-lesson.ts). It runs as every minute begins. The link is never in the notification: the app asks for it when the person
// joins, so access is checked again and written down. Both also get an email (reminderEmails.js):
// the parent's has the link, the teacher's opens the app.
import Booking from "../models/Booking.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import Family from "../../accounts/models/Family.js";
import GroupEnrollment from "../models/GroupEnrollment.js";
import GroupSession from "../models/GroupSession.js";
import Notification from "../../accounts/models/Notification.js";
import User from "../../accounts/models/User.js";
import { assignedChildFor, bookedChildFor } from "./assignedChild.js";
import { OPENS_EARLY_MINUTES, lessonWindow, sessionWindow, topicOf } from "./lessonRoom.js";
import { sendReminderEmails } from "./reminderEmails.js";
import { teacherZone } from "./teacherZone.js";
import { familyZone } from "../../../shared/familyZone.js";

const MINUTE_MS = 60 * 1000;

// "It has started" is still told this long after the start, when the server was away at the moment
const STARTED_MINUTES = 10;

const isDue = (window, now) => Boolean(window?.open) && now < window.startsAt;

const hasJustStarted = (window, now) =>
  Boolean(window) &&
  now >= window.startsAt &&
  now.getTime() - window.startsAt.getTime() < STARTED_MINUTES * MINUTE_MS;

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

/** Adds the teacher's email to those to send. `kind` is "starting" or "started". */
async function emailTeacher(emails, kind, teacherId, reminderKey, lesson) {
  emails.push({
    userId: teacherId,
    kind,
    timeZone: await teacherZone(teacherId),
    reminderKey,
    lesson,
  });
}

const groupLesson = (session) => ({
  startsAt: session.startsAt,
  minutes: session.minutes,
  topic: session.title,
  meetingUrl: session.meetingUrl,
  group: true,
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
  const lesson = {
    startsAt: window.startsAt,
    minutes: booking.minutes,
    topic,
    meetingUrl: booking.meetingUrl,
  };
  emails.push({
    userId: found.parentId,
    timeZone: familyZone(found.family),
    reminderKey: about.reminderKey,
    lesson: { ...lesson, teacherName: owner.name },
  });
  await emailTeacher(emails, "starting", booking.teacherId, about.reminderKey, {
    ...lesson,
    group: false,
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
      userId: found.parentId,
      timeZone: familyZone(found.family),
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
  await emailTeacher(
    emails,
    "starting",
    session.teacherId,
    String(session._id),
    groupLesson(session),
  );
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

/** Tells the teacher that a weekly lesson has started. */
async function startBooking(booking, window, emails) {
  if (!(await activeTeacher(booking.teacherId))) return 0;
  const found = await familyOf(booking);
  if (!found) return 0;
  const topic = topicOf(booking, window.date);
  const reminderKey = `start:${booking._id}:${window.startsAt.toISOString()}`;
  const link = addLink(booking.meetingUrl);
  const told = await remind({
    type: "lesson_started",
    familyId: booking.familyId,
    childId: booking.childId,
    bookingId: booking._id,
    reminderKey,
    userId: booking.teacherId,
    title: {
      en: `Your lesson with ${found.child.name} has started.${link.en}`,
      ar: `بدأ درسك مع ${found.child.name}.${link.ar}`,
    },
    ...(topic && { details: { en: topic, ar: topic } }),
  });
  await emailTeacher(emails, "started", booking.teacherId, reminderKey, {
    startsAt: window.startsAt,
    minutes: booking.minutes,
    topic,
    meetingUrl: booking.meetingUrl,
    group: false,
  });
  return told;
}

/** The same for a group session that somebody has a seat in. */
async function startGroup(session, _window, emails) {
  if (!(await activeTeacher(session.teacherId))) return 0;
  if (!(await GroupEnrollment.exists({ sessionId: session._id, status: "active" }))) return 0;
  const reminderKey = `start:${session._id}`;
  const link = addLink(session.meetingUrl);
  const told = await remind({
    type: "lesson_started",
    userId: session.teacherId,
    groupSessionId: session._id,
    reminderKey,
    title: {
      en: `Your group session "${session.title}" has started.${link.en}`,
      ar: `بدأت جلسة المجموعة "${session.title}".${link.ar}`,
    },
  });
  await emailTeacher(emails, "started", session.teacherId, reminderKey, groupLesson(session));
  return told;
}

/**
 * Sends every reminder that is due and was not sent yet. Gives back how many were sent in the app.
 */
export function sendLessonReminders(now = new Date()) {
  const soon = new Date(now.getTime() + OPENS_EARLY_MINUTES * MINUTE_MS);
  return tellAbout(now, { $gt: now, $lte: soon }, isDue, remindBooking, remindGroup);
}

/** Tells the teachers whose session has just started, once. Gives back how many, in the app. */
export function sendLessonStarts(now = new Date()) {
  const from = new Date(now.getTime() - STARTED_MINUTES * MINUTE_MS);
  return tellAbout(now, { $gt: from, $lte: now }, hasJustStarted, startBooking, startGroup);
}

/**
 * Tells about the lessons and the group sessions that are due: first everyone in the app, then the
 * emails, so a slow email holds nobody's notice.
 */
async function tellAbout(now, groupStart, due, tellBooking, tellGroup) {
  // A time zone can be a day ahead of UTC or behind it, so the days around today are enough
  const today = now.getUTCDay();
  const bookings = await Booking.find({
    status: "active",
    approval: { $ne: "pending" },
    weekday: { $in: [(today + 6) % 7, today, (today + 1) % 7] },
  }).lean();
  const sessions = await GroupSession.find({
    status: "active",
    startsAt: groupStart,
  }).lean();

  const emails = [];
  let sent = 0;
  for (const [lesson, window, send] of [
    ...bookings.map((booking) => [booking, lessonWindow(booking, now), tellBooking]),
    ...sessions.map((session) => [session, sessionWindow(session, now), tellGroup]),
  ]) {
    if (!due(window, now)) continue;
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

/** Both at the same time, so the emails of one never hold up the other. */
async function runSafely() {
  const runs = await Promise.allSettled([sendLessonStarts(), sendLessonReminders()]);
  for (const { reason } of runs.filter(({ status }) => status === "rejected")) {
    console.error(`Lesson reminders failed: ${reason.message}`);
  }
}

/** Runs now and as each minute begins: lessons start on a minute, so both notices are on time. */
export function startLessonReminders() {
  void runSafely();
  const next = () => {
    setTimeout(
      () => {
        void runSafely();
        next();
      },
      // A little into the minute, so the timer never fires just before it
      MINUTE_MS - (Date.now() % MINUTE_MS) + 50,
    ).unref();
  };
  next();
}
