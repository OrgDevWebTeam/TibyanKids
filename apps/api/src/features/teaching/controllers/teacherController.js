import { assignedLevel } from "../../progress/services/childLevel.js";
import { childrenNeedingReason, requireReason } from "../services/progressAccess.js";
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import LearnerProfile from "../../progress/models/LearnerProfile.js";
import TeacherAvailability from "../models/TeacherAvailability.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import { settings } from "../../../shared/settings/platformSettings.js";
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
import { addDays, clockAt, startOfDay } from "../../../shared/days.js";
import { covers, readIn, teacherZone } from "../services/teacherZone.js";
import { historyRange, withJoined } from "../services/lessonHistory.js";
import { sessionNotes, showTeacherNote } from "../services/pastSessionNotes.js";
import { pastLessons } from "../services/pastLessons.js";
import { biggestGaps } from "../services/sessionContext.js";
import { topicOf } from "../services/lessonRoom.js";
import { studentSummaries } from "../services/studentSummaries.js";
import { linkIsTaken, saveMeetingUrl } from "../services/meetingLink.js";
import { recordedLessons, showRecording } from "./sessionRecordingController.js";
import { showToTeacher } from "../services/showBooking.js";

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
