// The teacher's side (BE-08): their weekly hours, their children and their bookings. Children are
// only ever reached through src/teaching/assignedChild.js (security gate 2).
import AppError from "../utils/AppError.js";
import Booking from "../Models/Booking.js";
import LearnerProfile from "../Models/LearnerProfile.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import config from "../config/env.js";
import { findAssignedChild, reachableChildren, teacherView } from "../teaching/assignedChild.js";
import { fitsIn, showWindow, toClock, toMinute } from "../teaching/weeklyTime.js";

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
});

export async function getAvailability(req, res) {
  const availability = await TeacherAvailability.findOne({ teacherId: req.user._id }).lean();
  res.status(200).json({
    status: "success",
    timeZone: availability?.timeZone ?? config.familyTimeZone,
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
    { $set: { windows, timeZone: config.familyTimeZone } },
    { upsert: true, returnDocument: "after", runValidators: true },
  );
  res.status(200).json({
    status: "success",
    timeZone: availability.timeZone,
    windows: availability.windows.map(showWindow),
  });
}

export async function listMyChildren(req, res) {
  const assignments = await TeacherAssignment.find({ teacherId: req.user._id, status: "active" })
    .select("childId")
    .lean();
  const children = await reachableChildren(assignments);
  res.status(200).json({ status: "success", children: children.map(teacherView) });
}

/** One child: the limited view and where they stand in the Quran (codes and counts only). */
export async function getMyChild(req, res) {
  const found = await findAssignedChild(req, req.params.childId);
  if (!found) throw new AppError(404, "Child not found");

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

  res.status(200).json({
    status: "success",
    bookings: bookings.map((booking) => ({
      ...showBooking(booking),
      child: teacherView(children.get(String(booking.childId))),
    })),
  });
}
