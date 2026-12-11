// The teacher's side (BE-08): their weekly hours, their children and their bookings. Children are
// only ever reached through src/teaching/assignedChild.js (security gate 2).
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Booking from "../Models/Booking.js";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import Notification from "../Models/Notification.js";
import LearnerProfile from "../Models/LearnerProfile.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import config from "../config/env.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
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

/**
 * PATCH /teacher/bookings/:bookingId/cancel: the teacher cancels one of their own weekly lessons,
 * for example before changing their hours (setAvailability refuses hours that leave a lesson out).
 * The cancel, the parent's notification and the audit event happen together or not at all.
 */
export async function cancelMyBooking(req, res) {
  if (!mongoose.isValidObjectId(req.params.bookingId)) throw new AppError(404, "Booking not found");

  const booking = await inTransaction(async (session) => {
    // Only the teacher's own active lesson: anything else is "not found"
    const cancelled = await Booking.findOneAndUpdate(
      { _id: { $eq: String(req.params.bookingId) }, teacherId: req.user._id, status: "active" },
      { $set: { status: "cancelled", cancelledAt: new Date(), cancelReason: "teacher" } },
      { returnDocument: "after", session },
    );
    if (!cancelled) return null;

    const child = await Child.findById(cancelled.childId).select("name").session(session).lean();
    const family = await Family.findById(cancelled.familyId)
      .select("parentId")
      .session(session)
      .lean();
    if (family) {
      await Notification.create(
        [
          {
            userId: family.parentId,
            familyId: cancelled.familyId,
            childId: cancelled.childId,
            type: "lesson_cancelled",
            title: {
              en: `${child?.name ?? "Your child"}: the teacher cancelled a weekly lesson.`,
              ar: `${child?.name ?? "طفلك"}: ألغى المعلم درسًا أسبوعيًا.`,
            },
          },
        ],
        { session },
      );
    }
    await recordAudit({
      actor: req.user,
      action: "booking.cancelled",
      target: { type: "Booking", id: cancelled._id },
      session,
    });
    return cancelled;
  });

  if (!booking) throw new AppError(404, "Booking not found");
  res.status(200).json({ status: "success", booking: showBooking(booking) });
}
