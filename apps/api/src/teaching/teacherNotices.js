// What a teacher is told in their inbox (FE-08, design "9 · Notifications"): a new weekly lesson, a
// recitation to review, and a session tomorrow. The notice 15 minutes before a lesson is in
// lessonReminders.js, and a parent's message in messageController.js.
import Booking from "../Models/Booking.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import GroupEnrollment from "../Models/GroupEnrollment.js";
import GroupSession from "../Models/GroupSession.js";
import Notification from "../Models/Notification.js";
import AudioRecording from "../Models/AudioRecording.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherNote from "../Models/TeacherNote.js";
import User from "../Models/User.js";
import config from "../config/env.js";
import { WAITING_SOURCES } from "../notes/noteRules.js";
import { weekdayOf } from "../planner/planDay.js";
import { surahName } from "../quran/quranProgress.js";
import { addDays, clockAt, dayOf } from "../summaries/days.js";
import { assignedChildFor, bookedChildFor } from "./assignedChild.js";
import { lessonWindow, sessionWindow } from "./lessonRoom.js";
import { reviewTeachers, teachersOf } from "./reviewTeacher.js";
import { teacherZones } from "./teacherZone.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const EVERY_MS = 5 * 60 * 1000;

/** Saves a notice once. A second run, or a second server, finds it already there. */
async function tellOnce(notice) {
  try {
    await Notification.create(notice);
    return 1;
  } catch (error) {
    if (error.code === 11000) return 0;
    throw error;
  }
}

const activeTeacher = (id) => User.exists({ _id: id, role: "teacher", status: "active" });

/** "Monday at 4:00 PM", where the teacher is. */
function dayAndTime(startsAt, timeZone) {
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

// What the teacher still has to do before a lesson without a link
const addLink = (meetingUrl) =>
  meetingUrl ? { en: "", ar: "" } : { en: " Add the Meet link.", ar: " أضف رابط Meet." };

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
 * teachers who are available now are told, without the child's name.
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

/** The same for an Arabic word or sentence the child could not read (src/arabic/arabicReviews.js). */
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

/** The teachers whose weekly hours are on now and who give this subject. */
async function availableTeachers(subject, now) {
  const hours = await TeacherAvailability.find({ "windows.0": { $exists: true } }).lean();
  const on = hours.filter(({ windows, timeZone }) => {
    const { date, minute } = clockAt(now, timeZone);
    const weekday = weekdayOf(date);
    return windows.some((w) => w.weekday === weekday && w.start <= minute && minute < w.end);
  });
  const active = await User.distinct("_id", {
    _id: { $in: on.map(({ teacherId }) => teacherId) },
    role: "teacher",
    status: "active",
  });
  return teachersOf(subject, active);
}

/** Every teacher finds it in their queue; only those available now are told. No child is named. */
async function tellAvailableTeachers(sessionId, subject, now = new Date()) {
  const what =
    subject === "arabic"
      ? { en: "An Arabic reading", ar: "قراءة عربية" }
      : { en: "A recitation", ar: "تلاوة" };
  if (!config.teacherRecordingAccess) return;
  const attemptIds = await TeacherNote.distinct("attemptId", {
    sessionId,
    source: { $in: WAITING_SOURCES },
  });
  if (!(await AudioRecording.exists({ attemptId: { $in: attemptIds } }))) return;
  for (const userId of await availableTeachers(subject, now)) {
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

async function runSafely() {
  try {
    await tellTomorrowsLessons();
  } catch (error) {
    console.error(`Notices for tomorrow's lessons failed: ${error.message}`);
  }
}

export function startTomorrowNotices() {
  runSafely();
  setInterval(runSafely, EVERY_MS).unref();
}
