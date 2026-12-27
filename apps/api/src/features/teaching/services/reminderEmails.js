// The emails around the start of a lesson or a group session (BE-20): to the parent 15 minutes before,
// with its Google Meet link, and to the teacher 15 minutes before and at the start, with a button to
// the app. lessonReminders.js decides which are due and makes the notification in the app; this
// sends the email that goes with it, once. The notification keeps when: `emailedAt`.
import Notification from "../../accounts/models/Notification.js";
import { mailer } from "../../../shared/email/mailer.js";
import { addressOf } from "./lessonMails.js";

const MINUTE_MS = 60 * 1000;

// A teacher may still add the link after the first reminder. The email waits for it until this long
// before the start, and then goes without it.
export const LINK_WAIT_MINUTES = 5;

// The job runs every minute, so one run stops here and the next one sends the rest
const RUN_MS = 50 * 1000;

/**
 * Sends one email, unless it was sent already or should still wait for the link. `kind` is for a
 * teacher, "starting" or "started": they are the one who adds the link, so theirs never waits.
 */
async function sendOne({ userId, kind, timeZone, reminderKey, lesson }, now) {
  const left = lesson.startsAt.getTime() - now.getTime();
  if (!kind && !lesson.meetingUrl && left > LINK_WAIT_MINUTES * MINUTE_MS) return;

  const notice = await Notification.findOne({ userId, reminderKey, emailedAt: null })
    .select("_id")
    .lean();
  if (!notice) return;
  const to = await addressOf(userId);
  if (!to) return;

  // The key makes the provider send it once, also when two servers get here together
  if (kind) {
    const { meetingUrl, ...details } = lesson;
    await mailer.sendLessonNoticeEmail({
      to,
      key: reminderKey,
      audience: "teacher",
      kind,
      timeZone,
      hasLink: Boolean(meetingUrl),
      ...details,
    });
  } else {
    await mailer.sendLessonStartingEmail({ to, reminderKey, timeZone, ...lesson });
  }
  await Notification.updateOne({ _id: notice._id }, { $set: { emailedAt: new Date() } });
}

/** Sends the emails that are due. One that fails is tried again in the next run, until the start. */
export async function sendReminderEmails(emails, now) {
  const stopAt = Date.now() + RUN_MS;
  for (const email of emails) {
    if (Date.now() > stopAt) return;
    try {
      await sendOne(email, now);
    } catch (error) {
      // Ids only: no address and no link in the log
      console.error(`Reminder email ${email.reminderKey} failed: ${error.message}`);
    }
  }
}
