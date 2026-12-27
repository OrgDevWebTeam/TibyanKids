import { assignedLevel } from "../../progress/services/childLevel.js";
// The teacher's side (BE-08): their weekly hours, their children and their bookings. Children are
// only ever reached through src/features/teaching/services/assignedChild.js (security gate 2).
import { childrenNeedingReason, requireReason } from "../services/progressAccess.js";
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import LearnerProfile from "../../progress/models/LearnerProfile.js";
import TeacherAvailability from "../models/TeacherAvailability.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TeacherProfile from "../models/TeacherProfile.js";
import User from "../../accounts/models/User.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import {
  findAssignedChild,
  findBookedChild,
  lessonChildren,
  reachableChildren,
  teacherView,
} from "../services/assignedChild.js";
import { showWindow, toClock, toMinute } from "../services/weeklyTime.js";
import { invalidInput } from "../../../shared/middleware/validate.js";
import { pastLessonsQuerySchema } from "../validation/teacherValidation.js";
import { addDays, clockAt, dayOf, startOfDay } from "../../../shared/days.js";
import { covers, readIn, saveTeacherZone, teacherZone } from "../services/teacherZone.js";
import { historyRange, withJoined } from "../services/lessonHistory.js";
import { sessionNotes, showTeacherNote } from "../services/pastSessionNotes.js";
import { pastLessons } from "../services/pastLessons.js";
import { biggestGaps } from "../services/sessionContext.js";
import { showProfile } from "../services/teacherProfile.js";
import { lessonWindow, topicOf } from "../services/lessonRoom.js";
import { studentSummaries } from "../services/studentSummaries.js";
import { linkIsTaken, saveMeetingUrl } from "../services/meetingLink.js";
import { recordedLessons, showRecording } from "./sessionRecordingController.js";

export const showBooking = (booking) => ({
  id: booking._id,
  teacherId: booking.teacherId,
  childId: booking.childId,
  weekday: booking.weekday,
  start: toClock(booking.start),
  end: toClock(booking.start + booking.minutes),
  minutes: booking.minutes,
  timeZone: booking.timeZone,
  // The date of the first lesson, or null: from the booking on
  startsOn: booking.startsOn ?? null,
  // The parent asked for a time outside the teacher's weekly hours
  outsideHours: booking.outsideHours === true,
  status: booking.status,
  // "pending": a parent's request the teacher has not accepted yet
  approval: booking.approval ?? "accepted",
  // The title the teacher gave the session, and what they told the parent when accepting
  title: booking.title ?? null,
  acceptNote: booking.acceptNote ?? null,
  subject: booking.subject ?? null,
  // What the parent asked for when booking. null: left to the teacher
  topic: booking.topic ?? null,
  // What the parent wrote for the teacher when booking
  parentNote: booking.parentNote ?? null,
  // Only whether there is a link: a family gets the link itself from the room route
  hasMeetingLink: Boolean(booking.meetingUrl),
  ...comingLessons(booking),
});

/**
 * A booking as its teacher reads it: the weekday, the hours and the first day where the teacher is
 * now. `nextLesson.date` still names the lesson in addresses; `nextLesson.day` is the teacher's day.
 */
export function showToTeacher(booking, timeZone) {
  const shown = showBooking(booking);
  const there = readIn(booking, timeZone);
  return {
    ...shown,
    weekday: there.weekday,
    start: toClock(there.start),
    end: toClock(there.start + booking.minutes),
    timeZone,
    startsOn: there.startsOn ?? null,
    nextLesson: shown.nextLesson && {
      ...shown.nextLesson,
      day: dayOf(shown.nextLesson.startsAt, timeZone),
    },
  };
}

/** The next lesson that will happen, and the coming dates with a topic or cancelled on their own. */
function comingLessons(booking) {
  if (booking.status !== "active" || booking.approval === "pending")
    return { nextLesson: null, topics: [], cancelledDates: [], notInPlan: [] };
  const { date, startsAt, closesAt } = lessonWindow(booking);
  const today = dayOf(new Date(), booking.timeZone);
  const coming = (which) =>
    (booking.skipped ?? [])
      .filter((skip) => skip.date >= today && which(skip))
      .map((skip) => skip.date)
      .sort();
  return {
    nextLesson: { date, startsAt, endsAt: closesAt, topic: topicOf(booking, date) },
    topics: (booking.topics ?? [])
      .filter((item) => item.date >= today)
      .map((item) => ({ date: item.date, topic: item.topic }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    cancelledDates: coming((skip) => skip.by !== "plan"),
    // The weeks the family's plan has no session for (src/features/teaching/services/planLessons.js)
    notInPlan: coming((skip) => skip.by === "plan"),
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
  const timeZone = req.body.timeZone ?? (await teacherZone(req.user._id));
  const windows = req.body.windows
    .map(({ weekday, start, end }) => ({
      weekday: Number(weekday),
      start: toMinute(String(start)),
      end: toMinute(String(end)),
    }))
    .sort((a, b) => a.weekday - b.weekday || a.start - b.start);

  const bookings = await Booking.find({ teacherId: req.user._id, status: "active" }).lean();
  // A lesson the teacher accepted outside their hours does not hold them
  const outside = bookings.filter(
    (booking) =>
      !booking.outsideHours &&
      !covers(windows, { ...readIn(booking, timeZone), minutes: booking.minutes }),
  );
  if (outside.length > 0) {
    return res.status(409).json({
      status: "fail",
      message: "Some weekly lessons are outside these hours. Cancel them first.",
      bookings: outside.map((booking) => showToTeacher(booking, timeZone)),
    });
  }

  const availability = await TeacherAvailability.findOneAndUpdate(
    { teacherId: req.user._id },
    { $set: { windows, timeZone } },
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
      level: assignedLevel(child),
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
    child: { ...teacherView(found.child), level: assignedLevel(found.child) },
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
  const all = await Booking.find({ teacherId: req.user._id, status: "active" })
    .sort({ weekday: 1, start: 1 })
    .lean();
  // Assigned or not yet: a booking is how the teacher first meets the child
  const children = new Map(
    (await lessonChildren(req.user._id, all)).map((child) => [String(child._id), child]),
  );
  const bookings = all.filter((booking) => children.has(String(booking.childId)));

  // The child's biggest gap, for the session's page (mistake counts only, no audio is read)
  const gaps = await biggestGaps(bookings.map((booking) => booking.childId));
  const timeZone = await teacherZone(req.user._id);

  res.status(200).json({
    status: "success",
    bookings: bookings.map((booking) => ({
      ...showToTeacher(booking, timeZone),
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
  const found = await Booking.findOne(mine).select("childId teacherId meetingUrl").lean();
  // Security gate 2, as for the room
  if (!found || !(await findBookedChild(req, found))) {
    throw new AppError(404, "Booking not found");
  }

  const meetingUrl = req.body.url === null ? null : String(req.body.url);
  if (meetingUrl && (await linkIsTaken(meetingUrl, { exceptId: found._id }))) {
    throw new AppError(409, "This link is already used for another lesson. Make a new one");
  }
  const booking = await saveMeetingUrl(Booking, mine, found, meetingUrl);
  if (!booking) throw new AppError(404, "Booking not found");
  const shown = showToTeacher(booking, await teacherZone(req.user._id));
  res.status(200).json({ status: "success", booking: { ...shown, meetingUrl } });
}

/** GET /teacher/lessons/past: the teacher's lessons that already happened, newest first. */
export async function listPastLessons(req, res) {
  // 1. The range: checked by the schema, then the defaults, the order and the length
  const query = pastLessonsQuerySchema.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const timeZone = await teacherZone(req.user._id);
  const { from, to } = historyRange(query.data, timeZone);
  const since = startOfDay(from, timeZone);
  const until = startOfDay(addDays(to, 1), timeZone);

  // 2. The teacher's bookings that could have a lesson in the range: active or cancelled, made
  //    before the range ends, and not cancelled before it starts
  const candidates = await Booking.find({
    teacherId: req.user._id,
    createdAt: { $lt: until },
    // A request never accepted had no lessons
    approval: { $ne: "pending" },
    $or: [{ cancelledAt: null }, { cancelledAt: { $gt: since } }],
  }).lean();

  // 3. Only children the teacher may still see (security gate 2), as in listMyBookings
  const children = new Map(
    (await lessonChildren(req.user._id, candidates)).map((child) => [String(child._id), child]),
  );
  const bookings = candidates.filter((booking) => children.has(String(booking.childId)));

  // 4. Each booking's past lessons, with the child's limited view and who joined
  const found = bookings.flatMap((booking) =>
    // A day more on each side: the teacher may have been in another zone when it was booked
    pastLessons(booking, { from: addDays(from, -1), to: addDays(to, 1) })
      .filter(({ startsAt }) => startsAt >= since && startsAt < until)
      .map((lesson) => {
        const there = clockAt(lesson.startsAt, timeZone);
        return {
          bookingId: booking._id,
          // `date` names the lesson in addresses; `day` is the day where the teacher is
          date: lesson.date,
          day: there.date,
          start: toClock(there.minute),
          end: toClock(there.minute + booking.minutes),
          startsAt: lesson.startsAt,
          opensAt: lesson.opensAt,
          endsAt: lesson.endsAt,
          subject: booking.subject ?? null,
          topic: topicOf(booking, lesson.date),
          child: teacherView(children.get(String(booking.childId))),
        };
      }),
  );

  const noteOf = await sessionNotes({ teacherId: req.user._id, kind: "weekly" }, showTeacherNote);
  const recorded = await recordedLessons(bookings.map((booking) => booking._id));
  const lessons = (await withJoined(found)).map((lesson) => {
    const recording = recorded.get(`${lesson.bookingId}:${lesson.date}`);
    return {
      ...lesson,
      note: noteOf({ childId: lesson.child.id, sessionId: lesson.bookingId, date: lesson.date }),
      // The video the teacher uploaded of this lesson, or null
      recording: recording ? showRecording(recording) : null,
    };
  });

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
  const { name, honorific, nationality, city, country, background, ageBands, teaches } = req.body;
  const { yearsOfExperience, subjects, experiences, qualifications } = req.body;
  await inTransaction(async (session) => {
    await User.updateOne(
      { _id: req.user._id },
      { $set: { name } },
      { runValidators: true, session },
    );
    await TeacherProfile.findOneAndUpdate(
      { teacherId: req.user._id },
      {
        $set: {
          honorific,
          nationality,
          city,
          country,
          background,
          ageBands,
          teaches,
          yearsOfExperience,
          subjects,
          experiences,
          qualifications,
        },
      },
      { upsert: true, runValidators: true, setDefaultsOnInsert: true, session },
    );
  });
  res.status(200).json({ status: "success", profile: await showProfile(await me(req)) });
}

/** The teacher's settings: their language, and where they are. */
async function showSettings(teacherId) {
  const [user, timeZone] = await Promise.all([
    User.findById(teacherId).select("preferences").lean(),
    teacherZone(teacherId),
  ]);
  return { locale: user?.preferences?.locale ?? "ar", timeZone };
}

/** GET /teacher/settings */
export async function getMySettings(req, res) {
  res.status(200).json({ status: "success", settings: await showSettings(req.user._id) });
}

/** PATCH /teacher/settings: saves only the settings sent, checked by teacherSettingsSchema. */
export async function saveMySettings(req, res) {
  // Each setting by name, so only these can ever be written
  const { locale, timeZone } = req.body;
  if (locale !== undefined) {
    await User.updateOne(
      { _id: req.user._id },
      { $set: { "preferences.locale": locale } },
      { runValidators: true },
    );
  }
  if (timeZone !== undefined) await saveTeacherZone(req.user._id, String(timeZone));
  res.status(200).json({ status: "success", settings: await showSettings(req.user._id) });
}
