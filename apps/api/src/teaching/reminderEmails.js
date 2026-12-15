// The email to the parent 15 minutes before a lesson or a group session, with its Google Meet link
// (BE-20). lessonReminders.js decides which lessons are due and makes the notification in the app;
// this sends the email that goes with it, once. The notification keeps when: `emailedAt`.
import Notification from "../Models/Notification.js";
import User from "../Models/User.js";
import { familyZone } from "../utils/familyZone.js";
import { mailer } from "../utils/mailer.js";

const MINUTE_MS = 60 * 1000;

// A teacher may still add the link after the first reminder. The email waits for it until this long
// before the start, and then goes without it.
export const LINK_WAIT_MINUTES = 5;

// The job runs every minute, so one run stops here and the next one sends the rest
const RUN_MS = 50 * 1000;

/** Sends one email, unless it was sent already or should still wait for the link. */
async function sendOne({ parentId, family, reminderKey, lesson }, now) {
  const left = lesson.startsAt.getTime() - now.getTime();
  if (!lesson.meetingUrl && left > LINK_WAIT_MINUTES * MINUTE_MS) return;

  const notice = await Notification.findOne({ userId: parentId, reminderKey, emailedAt: null })
    .select("_id")
    .lean();
  if (!notice) return;
  const parent = await User.findOne({
    _id: parentId,
    status: "active",
    emailVerifiedAt: { $ne: null },
  })
    .select("email")
    .lean();
  if (!parent) return;

  // The key makes the provider send it once, also when two servers get here together
  await mailer.sendLessonStartingEmail({
    to: parent.email,
    reminderKey,
    timeZone: familyZone(family),
    ...lesson,
  });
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
