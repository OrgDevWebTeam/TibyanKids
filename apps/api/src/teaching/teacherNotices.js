// What a teacher is told in their inbox (FE-08, design "9 · Notifications"): a new weekly lesson, a
// recitation to review, and a session tomorrow. The notice 15 minutes before a lesson is in
// lessonReminders.js, and a parent's message in messageController.js.
import { settings } from "../config/platformSettings.js";
import Booking from "../Models/Booking.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import GroupEnrollment from "../Models/GroupEnrollment.js";
import GroupSession from "../Models/GroupSession.js";
import Notification from "../Models/Notification.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherNote from "../Models/TeacherNote.js";
import User from "../Models/User.js";
import { surahName } from "../quran/quranProgress.js";
import { addDays, dayOf } from "../summaries/days.js";
import { assignedChildFor } from "./assignedChild.js";
import { lessonWindow, sessionWindow } from "./lessonRoom.js";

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

/** "Mon 7 Dec, 10:00 AM", where the teacher is: the date and time of the design's notices. */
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

/** Tells the teacher that a parent booked a weekly lesson with them. */
export async function tellNewBooking(booking, child) {
  const { startsAt } = lessonWindow(booking);
  const when = dayAndTime(startsAt, booking.timeZone);
  const first = shortDayAndTime(startsAt, booking.timeZone);
  const link = addLink(booking.meetingUrl);
  await Notification.create({
    type: "lesson_booked",
    userId: booking.teacherId,
    familyId: booking.familyId,
    childId: booking.childId,
    bookingId: booking._id,
    title: {
      en: `${child.name}: new weekly lesson, ${when.en}.${link.en}`,
      ar: `${child.name}: درس أسبوعي جديد، ${when.ar}.${link.ar}`,
    },
    details: {
      en: `${child.name}'s parent booked ${first.en}.`,
      ar: `حجز ولي أمر ${child.name} موعد ${first.ar}.`,
    },
  });
}

/**
 * Tells the child's teachers that recitations of this Quran session wait for them. One unread
 * notice per child is enough: the queue has them all.
 */
export async function tellRecitationsToReview({ _id: sessionId, childId, familyId }) {
  // The first recitation of the session that waits, for the line under the title
  const first = await TeacherNote.findOne({ sessionId, attemptId: { $ne: null } })
    .sort({ ayah: 1 })
    .select("surah ayah source")
    .lean();
  const assignments = await TeacherAssignment.find({ childId, status: "active" })
    .select("teacherId")
    .lean();
  for (const { teacherId } of assignments) {
    const found = await assignedChildFor(teacherId, childId);
    if (!found || !(await activeTeacher(teacherId))) continue;
    const notice = { type: "recitation_to_review", userId: teacherId, childId };
    if (await Notification.exists({ ...notice, readAt: null })) continue;
    await tellOnce({
      ...notice,
      familyId,
      reminderKey: `review:${sessionId}`,
      title: {
        en: `${found.child.name} has a new recitation to review.`,
        ar: `${found.child.name}: تلاوة جديدة بانتظار مراجعتك.`,
      },
      ...(first && { details: recitationLine(found.child.name, first) }),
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
    weekday: { $in: [6, 0, 1, 2].map((days) => (today + days) % 7) },
  }).lean();
  return bookings.flatMap((booking) => {
    const { startsAt } = lessonWindow(booking, now);
    if (!isTomorrow(startsAt, booking.timeZone, now)) return [];
    return {
      id: booking._id,
      teacherId: booking.teacherId,
      reminderKey: `tomorrow:${booking._id}:${startsAt.toISOString()}`,
      async notice() {
        // Only a lesson that will happen: the same teacher, and a child with consent
        const found = await assignedChildFor(booking.teacherId, booking.childId);
        if (!found?.assignment._id.equals(booking.assignmentId)) return null;
        if (!(await ConsentRecord.hasActiveConsent(booking.childId))) return null;
        const when = dayAndTime(startsAt, booking.timeZone);
        const short = shortDayAndTime(startsAt, booking.timeZone);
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
  const hours = await TeacherAvailability.find({
    teacherId: { $in: sessions.map((session) => session.teacherId) },
  })
    .select("teacherId timeZone")
    .lean();
  const zones = new Map(hours.map(({ teacherId, timeZone }) => [String(teacherId), timeZone]));
  return sessions.flatMap((session) => {
    const timeZone = zones.get(String(session.teacherId)) ?? settings.timeZone;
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
