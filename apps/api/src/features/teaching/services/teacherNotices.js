// What a teacher is told in their inbox (FE-08, design "9 · Notifications"): a new weekly lesson, a
// recitation to review, and a session tomorrow. The notice 15 minutes before a lesson is in
// lessonReminders.js, and a parent's message in messageController.js.
import Notification from "../../accounts/models/Notification.js";
import AudioRecording from "../../quran/models/AudioRecording.js";
import TeacherNote from "../models/TeacherNote.js";
import config from "../../../shared/settings/env.js";
import { WAITING_SOURCES } from "./noteRules.js";
import { surahName } from "../../quran/services/quranProgress.js";
import { assignedChildFor } from "./assignedChild.js";
import { lessonWindow } from "./lessonRoom.js";
import { availableWhenRecorded, reviewTeachers } from "./reviewTeacher.js";

/** Saves a notice once. A second run, or a second server, finds it already there. */
export async function tellOnce(notice) {
  try {
    await Notification.create(notice);
    return 1;
  } catch (error) {
    if (error.code === 11000) return 0;
    throw error;
  }
}

/** "Monday at 4:00 PM", where the teacher is. */
export function dayAndTime(startsAt, timeZone) {
  const format = (locale, options) =>
    new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(startsAt);
  const time = { hour: "numeric", minute: "2-digit", hour12: true };
  const arabic = "ar-u-nu-latn";
  return {
    en: `${format("en-US", { weekday: "long" })} at ${format("en-US", time)}`,
    ar: `${format(arabic, { weekday: "long" })} الساعة ${format(arabic, time)}`,
  };
}

/** "Mon 7 Dec, 10:00 AM" in the time zone of whoever reads it: the date and time of the design's notices. */
export function shortDayAndTime(startsAt, timeZone) {
  const part = (locale, options) =>
    new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(startsAt);
  const both = (locale) =>
    [
      part(locale, { weekday: locale === "en-GB" ? "short" : "long" }),
      part(locale, { day: "numeric" }),
      part(locale, { month: locale === "en-GB" ? "short" : "long" }),
    ].join(" ");
  const time = { hour: "numeric", minute: "2-digit", hour12: true };
  const arabic = "ar-u-nu-latn";
  return {
    en: `${both("en-GB")}, ${part("en-US", time)}`,
    ar: `${both(arabic)}، ${part(arabic, time)}`,
  };
}

/** Tells the teacher that a parent asked for a weekly lesson: it waits in Reserved sessions. */
export async function tellNewBooking(booking, child) {
  const { startsAt } = lessonWindow(booking);
  const when = dayAndTime(startsAt, booking.timeZone);
  const first = shortDayAndTime(startsAt, booking.timeZone);
  await Notification.create({
    type: "lesson_booked",
    userId: booking.teacherId,
    familyId: booking.familyId,
    childId: booking.childId,
    bookingId: booking._id,
    title: {
      en: `${child.name}: new lesson request, ${when.en}. Accept it in Reserved sessions.`,
      ar: `${child.name}: طلب درس جديد، ${when.ar}. اقبله من الجلسات المحجوزة.`,
    },
    details: {
      en: `${child.name}'s parent asked for ${first.en}.`,
      ar: `طلب ولي أمر ${child.name} موعد ${first.ar}.`,
    },
  });
}

/**
 * Tells the teacher who reviews this child that recitations of this Quran session wait for them.
 * One unread notice per child is enough: the queue has them all. A child without a teacher: the
 * teachers who were available when it was recorded are told, without the child's name.
 */
export async function tellRecitationsToReview({ _id: sessionId, childId, familyId }) {
  // The first recitation of the session that waits, for the line under the title
  const first = await TeacherNote.findOne({ sessionId, attemptId: { $ne: null } })
    .sort({ ayah: 1 })
    .select("surah ayah source")
    .lean();
  await tellReviewer({
    sessionId,
    childId,
    familyId,
    subject: "quran",
    what: { en: "a new recitation", ar: "تلاوة جديدة" },
    line: first && ((name) => recitationLine(name, first)),
  });
}

/** The same for an Arabic word or sentence the child could not read (src/features/arabic/services/arabicReviews.js). */
export async function tellReadingToReview({ sessionId, childId, familyId, text }) {
  await tellReviewer({
    sessionId,
    childId,
    familyId,
    subject: "arabic",
    what: { en: "a new Arabic reading", ar: "قراءة عربية جديدة" },
    line: (name) => ({ en: `${name} read “${text}”.`, ar: `قراءة ${name}: «${text}».` }),
  });
}

async function tellReviewer({ sessionId, childId, familyId, subject, what, line }) {
  const teacherId = (await reviewTeachers([childId], subject)).get(String(childId));
  if (!teacherId) return tellAvailableTeachers(sessionId, subject);
  const found = await assignedChildFor(teacherId, childId);
  if (!found) return;
  const notice = { type: "recitation_to_review", userId: teacherId, childId };
  if (await Notification.exists({ ...notice, readAt: null })) return;
  await tellOnce({
    ...notice,
    familyId,
    reminderKey: `review:${sessionId}`,
    title: {
      en: `${found.child.name} has ${what.en} to review.`,
      ar: `${found.child.name}: ${what.ar} بانتظار مراجعتك.`,
    },
    ...(line && { details: line(found.child.name) }),
  });
}

/** Tells the teachers who were available when it was recorded. No child is named. */
async function tellAvailableTeachers(sessionId, subject) {
  const what =
    subject === "arabic"
      ? { en: "An Arabic reading", ar: "قراءة عربية" }
      : { en: "A recitation", ar: "تلاوة" };
  if (!config.teacherRecordingAccess) return;
  const attemptIds = await TeacherNote.distinct("attemptId", {
    sessionId,
    source: { $in: WAITING_SOURCES },
  });
  const recordings = await AudioRecording.find({ attemptId: { $in: attemptIds } })
    .select("childId createdAt")
    .lean();
  if (recordings.length === 0) return;
  const availableFor = await availableWhenRecorded(subject, recordings);
  for (const userId of new Set(recordings.flatMap(availableFor))) {
    const notice = { type: "recitation_to_review", userId };
    if (await Notification.exists({ ...notice, childId: null, readAt: null })) continue;
    await tellOnce({
      ...notice,
      reminderKey: `review:${sessionId}`,
      title: {
        en: `${what.en} is waiting for any available teacher.`,
        ar: `${what.ar} بانتظار مراجعة أي معلّم متاح.`,
      },
    });
  }
}

/** "Layla sent Surah Al-Ikhlas, Ayah 3. Our AI wasn't sure." */
function recitationLine(name, { surah, ayah, source }) {
  const surahs = surahName(surah);
  const unsure = source === "uncertain_ayah";
  return {
    en: `${name} sent Surah ${surahs.en}, Ayah ${ayah}.${unsure ? " Our AI wasn't sure." : ""}`,
    ar: `تلاوة ${name}: سورة ${surahs.ar}، الآية ${ayah}.${unsure ? " لم يكن الذكاء الاصطناعي متأكدًا." : ""}`,
  };
}
