// The teacher's side (BE-08): their weekly hours, their children and their bookings. Children are
// only ever reached through src/teaching/assignedChild.js (security gate 2).
import { childrenNeedingReason, requireReason } from "../teaching/progressAccess.js";
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Booking from "../Models/Booking.js";
import LearnerProfile from "../Models/LearnerProfile.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import TeacherProfile from "../Models/TeacherProfile.js";
import User from "../Models/User.js";
import { settings } from "../config/platformSettings.js";
import { inTransaction } from "../utils/inTransaction.js";
import { findAssignedChild, reachableChildren, teacherView } from "../teaching/assignedChild.js";
import { fitsIn, showWindow, toClock, toMinute } from "../teaching/weeklyTime.js";
import { invalidInput } from "../middlewares/validate.js";
import { pastLessonsQuerySchema } from "../validations/teacherValidation.js";
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { historyRange, withJoined } from "../teaching/lessonHistory.js";
import { sessionNotes, showTeacherNote } from "../teaching/sessionNotes.js";
import { pastLessons } from "../teaching/pastLessons.js";
import { biggestGaps } from "../teaching/sessionContext.js";
import { showProfile } from "../teaching/teacherProfile.js";
import { lessonWindow, topicOf } from "../teaching/lessonRoom.js";
import { studentSummaries } from "../teaching/studentSummaries.js";
import { linkIsTaken, saveMeetingUrl } from "../teaching/meetingLink.js";

export const showBooking = (booking) => ({
  id: booking._id,
  teacherId: booking.teacherId,
  childId: booking.childId,
  weekday: booking.weekday,
  start: toClock(booking.start),
  end: toClock(booking.start + booking.minutes),
  minutes: booking.minutes,
  timeZone: booking.timeZone,
  status: booking.status,
  subject: booking.subject ?? null,
  // What the parent asked for when booking. null: left to the teacher
  topic: booking.topic ?? null,
  // Only whether there is a link: a family gets the link itself from the room route
  hasMeetingLink: Boolean(booking.meetingUrl),
  ...comingLessons(booking),
});

/** The next lesson that will happen, and the coming dates with a topic or cancelled on their own. */
function comingLessons(booking) {
  if (booking.status !== "active") return { nextLesson: null, topics: [], cancelledDates: [] };
  const { date, startsAt, closesAt } = lessonWindow(booking);
  const today = dayOf(new Date(), booking.timeZone);
  return {
    nextLesson: { date, startsAt, endsAt: closesAt, topic: topicOf(booking, date) },
    topics: (booking.topics ?? [])
      .filter((item) => item.date >= today)
      .map((item) => ({ date: item.date, topic: item.topic }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    cancelledDates: (booking.skipped ?? [])
      .map((skip) => skip.date)
      .filter((day) => day >= today)
      .sort(),
  };
}

export async function getAvailability(req, res) {
  const availability = await TeacherAvailability.findOne({ teacherId: req.user._id }).lean();
  res.status(200).json({
    status: "success",
    timeZone: availability?.timeZone ?? settings.timeZone,
    windows: (availability?.windows ?? []).map(showWindow),
  });
}

/**
 * Replaces the teacher's weekly hours. Refused while an active booking would fall outside them:
 * the teacher (or the parent) cancels that booking first, so no family loses a lesson silently.
 */
export async function setAvailability(req, res) {
  const windows = req.body.windows
    .map(({ weekday, start, end }) => ({
      weekday: Number(weekday),
      start: toMinute(String(start)),
      end: toMinute(String(end)),
    }))
    .sort((a, b) => a.weekday - b.weekday || a.start - b.start);

  const bookings = await Booking.find({ teacherId: req.user._id, status: "active" }).lean();
  const outside = bookings.filter((booking) => !fitsIn(windows, booking));
  if (outside.length > 0) {
    return res.status(409).json({
      status: "fail",
      message: "Some weekly lessons are outside these hours. Cancel them first.",
      bookings: outside.map(showBooking),
    });
  }

  const availability = await TeacherAvailability.findOneAndUpdate(
    { teacherId: req.user._id },
    // The hours keep the zone they were made in: booked lessons follow it
    { $set: { windows }, $setOnInsert: { timeZone: settings.timeZone } },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
  res.status(200).json({
    status: "success",
    timeZone: availability.timeZone,
    windows: availability.windows.map(showWindow),
  });
}

/** "My students": each child with where they are, the last review and the messages written. */
export async function listMyChildren(req, res) {
  const assignments = await TeacherAssignment.find({ teacherId: req.user._id, status: "active" })
    .select("childId")
    .lean();
  const children = await reachableChildren(assignments);
  const summaries = await studentSummaries(
    req.user._id,
    children.map((child) => child._id),
  );
  const locked = await childrenNeedingReason(
    req,
    children.map((child) => child._id),
  );
  res.status(200).json({
    status: "success",
    children: children.map((child) => ({
      ...teacherView(child),
      ...summaries.get(String(child._id)),
      ...(locked.has(String(child._id))
        ? { current: null, lastReview: null, reasonRequired: true }
        : {}),
    })),
  });
}

/** One child: the limited view and where they stand in the Quran (codes and counts only). */
export async function getMyChild(req, res) {
  const found = await findAssignedChild(req, req.params.childId);
  if (!found) throw new AppError(404, "Child not found");
  await requireReason(req, found.child._id);

  const profile = await LearnerProfile.findOne({ childId: found.child._id }).lean();
  res.status(200).json({
    status: "success",
    child: teacherView(found.child),
    profile: profile
      ? {
          lastAyah: profile.lastAyah,
          repeatedErrors: profile.repeatedErrors.map(({ surah, ayah, wordIndex, code, count }) => ({
            surah,
            ayah,
            wordIndex,
            code,
            count,
          })),
        }
      : null,
  });
}

/** The teacher's active weekly lessons, only with children they may still see. */
export async function listMyBookings(req, res) {
  const assignments = await TeacherAssignment.find({ teacherId: req.user._id, status: "active" })
    .select("childId")
    .lean();
  const children = new Map(
    (await reachableChildren(assignments)).map((child) => [String(child._id), child]),
  );
  const bookings = await Booking.find({
    teacherId: req.user._id,
    status: "active",
    childId: { $in: [...children.values()].map((child) => child._id) },
  })
    .sort({ weekday: 1, start: 1 })
    .lean();

  // The child's biggest gap, for the session's page (mistake counts only, no audio is read)
  const gaps = await biggestGaps(bookings.map((booking) => booking.childId));

  res.status(200).json({
    status: "success",
    bookings: bookings.map((booking) => ({
      ...showBooking(booking),
      meetingUrl: booking.meetingUrl ?? null,
      biggestGap: gaps.get(String(booking.childId)) ?? null,
      child: teacherView(children.get(String(booking.childId))),
    })),
  });
}

/**
 * PUT /teacher/bookings/:bookingId/meeting-link: the Google Meet link of one of the teacher's weekly
 * lessons, or null to remove it. Every lesson needs a link of its own.
 */
export async function saveMeetingLink(req, res) {
  if (!mongoose.isValidObjectId(req.params.bookingId)) throw new AppError(404, "Booking not found");
  const mine = {
    _id: { $eq: String(req.params.bookingId) },
    teacherId: req.user._id,
    status: "active",
  };
  const found = await Booking.findOne(mine).select("childId meetingUrl").lean();
  // Security gate 2, as for the room
  if (!found || !(await findAssignedChild(req, found.childId))) {
    throw new AppError(404, "Booking not found");
  }

  const meetingUrl = req.body.url === null ? null : String(req.body.url);
  if (meetingUrl && (await linkIsTaken(meetingUrl, { exceptId: found._id }))) {
    throw new AppError(409, "This link is already used for another lesson. Make a new one");
  }
  const booking = await saveMeetingUrl(Booking, mine, found, meetingUrl);
  if (!booking) throw new AppError(404, "Booking not found");
  res.status(200).json({ status: "success", booking: { ...showBooking(booking), meetingUrl } });
}

/** GET /teacher/lessons/past: the teacher's lessons that already happened, newest first. */
export async function listPastLessons(req, res) {
  // 1. The range: checked by the schema, then the defaults, the order and the length
  const query = pastLessonsQuerySchema.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const timeZone = settings.timeZone;
  const { from, to } = historyRange(query.data, timeZone);

  // 2. Only children the teacher may still see (security gate 2), as in listMyBookings
  const assignments = await TeacherAssignment.find({ teacherId: req.user._id, status: "active" })
    .select("childId")
    .lean();
  const children = new Map(
    (await reachableChildren(assignments)).map((child) => [String(child._id), child]),
  );

  // 3. Their bookings that could have a lesson in the range: active or cancelled, made before
  //    the range ends, and not cancelled before it starts
  const bookings = await Booking.find({
    teacherId: req.user._id,
    childId: { $in: [...children.values()].map((child) => child._id) },
    createdAt: { $lt: startOfDay(addDays(to, 1), timeZone) },
    $or: [{ cancelledAt: null }, { cancelledAt: { $gt: startOfDay(from, timeZone) } }],
  }).lean();

  // 4. Each booking's past lessons, with the child's limited view and who joined
  const found = bookings.flatMap((booking) =>
    pastLessons(booking, { from, to }).map((lesson) => ({
      bookingId: booking._id,
      date: lesson.date,
      start: toClock(booking.start),
      end: toClock(booking.start + booking.minutes),
      startsAt: lesson.startsAt,
      opensAt: lesson.opensAt,
      endsAt: lesson.endsAt,
      subject: booking.subject ?? null,
      topic: topicOf(booking, lesson.date),
      child: teacherView(children.get(String(booking.childId))),
    })),
  );

  const noteOf = await sessionNotes({ teacherId: req.user._id, kind: "weekly" }, showTeacherNote);
  const lessons = (await withJoined(found)).map((lesson) => ({
    ...lesson,
    note: noteOf({ childId: lesson.child.id, sessionId: lesson.bookingId, date: lesson.date }),
  }));

  // 5. Newest first
  lessons.sort((a, b) => b.startsAt - a.startsAt);
  res.status(200).json({ status: "success", from, to, lessons });
}

// The login (authenticate) only puts the id and role on req.user, so the name is read here
const me = (req) => User.findById(req.user._id).select("name").lean();

/** GET /teacher/profile: the teacher's own profile, with empty fields if not filled in yet. */
export async function getMyProfile(req, res) {
  res.status(200).json({ status: "success", profile: await showProfile(await me(req)) });
}

/**
 * PUT /teacher/profile: saves the whole profile (lists included), checked by teacherProfileSchema
 * (unknown fields refused, every field filled). The teacher comes from the login only. The name is
 * saved on the user and the rest on the profile, together or not at all; the first save creates
 * the profile.
 */
export async function saveMyProfile(req, res) {
  // Each field by name, so only these can ever be written
  const { name, nationality, yearsOfExperience, subjects, experiences, qualifications } = req.body;
  await inTransaction(async (session) => {
    await User.updateOne(
      { _id: req.user._id },
      { $set: { name } },
      { runValidators: true, session },
    );
    await TeacherProfile.findOneAndUpdate(
      { teacherId: req.user._id },
      { $set: { nationality, yearsOfExperience, subjects, experiences, qualifications } },
      { upsert: true, runValidators: true, setDefaultsOnInsert: true, session },
    );
  });
  res.status(200).json({ status: "success", profile: await showProfile(await me(req)) });
}

/** The teacher's settings: their language, and the time zone of their hours (read only). */
async function showSettings(teacherId) {
  const [user, availability] = await Promise.all([
    User.findById(teacherId).select("preferences").lean(),
    TeacherAvailability.findOne({ teacherId }).select("timeZone").lean(),
  ]);
  return {
    locale: user?.preferences?.locale ?? "ar",
    timeZone: availability?.timeZone ?? settings.timeZone,
  };
}

/** GET /teacher/settings */
export async function getMySettings(req, res) {
  res.status(200).json({ status: "success", settings: await showSettings(req.user._id) });
}

/** PATCH /teacher/settings: saves only the settings sent, checked by teacherSettingsSchema. */
export async function saveMySettings(req, res) {
  // Each setting by name, so only these can ever be written
  const changes = {};
  if (req.body.locale !== undefined) changes["preferences.locale"] = req.body.locale;
  await User.updateOne({ _id: req.user._id }, { $set: changes }, { runValidators: true });
  res.status(200).json({ status: "success", settings: await showSettings(req.user._id) });
}
