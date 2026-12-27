// Tells the parent and the teacher 15 minutes before a weekly lesson or a group session (FR-NOT-001),
// and the teacher again when it starts. The child's reminder is not here: the child's own pages read
// their lessons (apps/web, use-child-lesson.ts). It runs as every minute begins. The link is never in the notification: the app asks for it when the person
// joins, so access is checked again and written down. Both also get an email (reminderEmails.js):
// the parent's has the link, the teacher's opens the app.
import Booking from "../models/Booking.js";
import GroupSession from "../models/GroupSession.js";
import { OPENS_EARLY_MINUTES, lessonWindow, sessionWindow } from "./lessonRoom.js";
import { sendReminderEmails } from "./reminderEmails.js";
import { remindBooking, remindGroup, startBooking, startGroup } from "./remindLesson.js";

const MINUTE_MS = 60 * 1000;

// "It has started" is still told this long after the start, when the server was away at the moment
const STARTED_MINUTES = 10;

/** Whether the room is open and the lesson has not started. */
const isDue = (window, now) => Boolean(window?.open) && now < window.startsAt;

/** Whether the lesson started some minutes ago. */
const hasJustStarted = (window, now) =>
  Boolean(window) &&
  now >= window.startsAt &&
  now.getTime() - window.startsAt.getTime() < STARTED_MINUTES * MINUTE_MS;

/** Sends every reminder that is due, once, and gives how many. */
export function sendLessonReminders(now = new Date()) {
  const soon = new Date(now.getTime() + OPENS_EARLY_MINUTES * MINUTE_MS);
  return tellAbout(now, { $gt: now, $lte: soon }, isDue, remindBooking, remindGroup);
}

/** Tells the teachers whose session has just started, once. Gives back how many, in the app. */
export function sendLessonStarts(now = new Date()) {
  const from = new Date(now.getTime() - STARTED_MINUTES * MINUTE_MS);
  return tellAbout(now, { $gt: from, $lte: now }, hasJustStarted, startBooking, startGroup);
}

/** Tells everyone in the app first, then by email, so a slow email holds nobody's notice. */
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
