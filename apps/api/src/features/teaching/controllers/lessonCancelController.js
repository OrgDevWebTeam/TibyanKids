// Cancelling lessons (FE-08, docs/contracts/lessons.md): one lesson on one date, or the weekly lesson
// for good. The parent and the teacher can both cancel until 15 minutes before it starts.
// Both sides are told in the app, whoever cancels, together with the cancel or not at all, and then by
// email (lessonMails.js).
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import Child from "../../children/models/Child.js";
import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { dayOf } from "../../../shared/days.js";
import { familyZone } from "../../../shared/familyZone.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { bookedChildFor } from "../services/assignedChild.js";
import { mailCancelled } from "../services/lessonMails.js";
import { lessonOn } from "../services/lessonDate.js";
import { lessonTimes, lessonWindow } from "../services/lessonRoom.js";
import { syncPlanLessonsSafely } from "../services/planLessons.js";
import { teacherZone } from "../services/teacherZone.js";
import { showBooking, showToTeacher } from "../services/showBooking.js";

// A lesson can be cancelled, by the parent or the teacher, until this long before it starts
// (Mohammad, 2026-12-25)
export const CANCEL_CLOSES_MINUTES = 15;

const bookingId = (req) => {
  if (!mongoose.isValidObjectId(req.params.bookingId)) throw new AppError(404, "Booking not found");
  return String(req.params.bookingId);
};

// "Wednesday 16 December", in both languages. The day is a calendar day, so it is written in UTC.
const longDay = (date) => {
  const write = (locale) =>
    new Intl.DateTimeFormat(locale, {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: "UTC",
    }).format(new Date(`${date}T00:00:00Z`));
  return { en: write("en-GB"), ar: write("ar-u-nu-latn") };
};

/**
 * Tells the parent that a lesson was cancelled, by the teacher or by themselves (so it stays in
 * their inbox). `date` is missing for the weekly lesson.
 */
async function tellParent(booking, date, session, by = "teacher") {
  const family = await Family.findById(booking.familyId)
    .select("parentId timeZone")
    .session(session)
    .lean();
  if (!family) return;
  const child = await Child.findById(booking.childId).select("name").session(session).lean();
  // `date` is the day where the teacher was when it was booked. Where the family lives it can be the day before or after.
  const day = date && longDay(dayOf(lessonTimes(booking, date).startsAt, familyZone(family)));
  if (by === "parent") {
    return tell(booking, family.parentId, session, {
      en: `${child?.name ?? "Your child"}: you cancelled ${day ? `the lesson on ${day.en}` : "a weekly lesson"}.`,
      ar: `${child?.name ?? "طفلك"}: ألغيت ${day ? `درس ${day.ar}` : "درسًا أسبوعيًا"}.`,
    });
  }
  await tell(booking, family.parentId, session, {
    en: `${child?.name ?? "Your child"}: the teacher cancelled ${day ? `the lesson on ${day.en}` : "a weekly lesson"}.`,
    ar: `${child?.name ?? "طفلك"}: ألغى المعلم ${day ? `درس ${day.ar}` : "درسًا أسبوعيًا"}.`,
  });
}

/**
 * Tells the teacher that a lesson was cancelled, by the parent or by themselves (so it stays in
 * their inbox too), when the teacher may still see the child's name.
 */
async function tellTeacher(booking, date, session, by = "parent") {
  const found = await bookedChildFor(booking.teacherId, booking);
  if (!found) return;
  const day =
    date &&
    longDay(dayOf(lessonTimes(booking, date).startsAt, await teacherZone(booking.teacherId)));
  if (by === "teacher") {
    return tell(booking, booking.teacherId, session, {
      en: `${found.child.name}: you cancelled ${day ? `the lesson on ${day.en}` : "the weekly lesson"}.`,
      ar: `${found.child.name}: ألغيت ${day ? `درس ${day.ar}` : "الدرس الأسبوعي"}.`,
    });
  }
  await tell(booking, booking.teacherId, session, {
    en: `${found.child.name}: the parent cancelled ${day ? `the lesson on ${day.en}` : "a weekly lesson"}.`,
    ar: `${found.child.name}: ألغى ولي الأمر ${day ? `درس ${day.ar}` : "درسًا أسبوعيًا"}.`,
  });
}

const tell = (booking, userId, session, title) =>
  Notification.create(
    [
      {
        userId,
        familyId: booking.familyId,
        childId: booking.childId,
        type: "lesson_cancelled",
        bookingId: booking._id,
        title,
      },
    ],
    { session },
  );

/** Too late to cancel: less than 15 minutes before the lesson starts, or it has started. */
export function tooLate(res, startsAt, now) {
  const cancelBefore = new Date(startsAt.getTime() - CANCEL_CLOSES_MINUTES * 60 * 1000);
  if (now <= cancelBefore) return false;
  res.status(409).json({
    status: "fail",
    error: "too_late",
    message: `A lesson can be cancelled until ${CANCEL_CLOSES_MINUTES} minutes before it starts`,
    cancelBefore,
  });
  return true;
}

/** The same for a weekly lesson: its next one decides. A request not accepted yet has none. */
function weeklyTooLate(res, booking) {
  const now = new Date();
  return booking.approval !== "pending" && tooLate(res, lessonWindow(booking, now).startsAt, now);
}

/** Ends a weekly lesson and runs `after` in the same transaction. Gives back the booking or null. */
const endWeekly = async (filter, cancelReason, after) => {
  const ended = await inTransaction(async (session) => {
    const booking = await Booking.findOneAndUpdate(
      filter,
      { $set: { status: "cancelled", cancelledAt: new Date(), cancelReason } },
      { returnDocument: "after", session },
    );
    if (booking) await after(booking, session);
    return booking;
  });
  // The child's other weekly lesson can use the sessions of this one
  if (ended) await syncPlanLessonsSafely(ended.familyId);
  return ended;
};

/** The lesson of the date in the URL, when it can still be cancelled. */
function comingLesson(req, booking, now) {
  const lesson = lessonOn(req.params.date, booking, now);
  if (lesson.startsAt <= now) throw new AppError(409, "This lesson has already started");
  return lesson;
}

/** Cancels the lesson of one date, once, and runs `after` in the same transaction. */
async function skipOnce(filter, skip, after) {
  const booking = await inTransaction(async (session) => {
    const updated = await Booking.findOneAndUpdate(
      { ...filter, "skipped.date": { $ne: skip.date } },
      { $push: { skipped: { ...skip, at: new Date() } } },
      { returnDocument: "after", runValidators: true, session },
    );
    if (updated) await after(updated, session);
    return updated;
  });
  // Cancelled by someone else at the same moment
  if (!booking) throw new AppError(409, "This lesson is already cancelled");
  // A later lesson of the month can take its place
  await syncPlanLessonsSafely(booking.familyId);
  return (await Booking.findById(booking._id)) ?? booking;
}

/** PATCH /children/:id/bookings/:bookingId/cancel: the parent ends the weekly lesson. */
export async function cancelBooking(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  const mine = { _id: { $eq: bookingId(req) }, childId: child._id, status: "active" };
  const found = await Booking.findOne(mine).lean();
  if (!found) throw new AppError(404, "Booking not found");

  // The next lesson decides. One that was already cancelled on its own does not count. A request
  // the teacher has not accepted has no lessons yet, so it can always be withdrawn.
  if (weeklyTooLate(res, found)) return;

  const booking = await endWeekly(mine, "parent", async (ended, session) => {
    await tellTeacher(ended, null, session);
    await tellParent(ended, null, session, "parent");
  });
  if (!booking) throw new AppError(404, "Booking not found");
  res.status(200).json({ status: "success", booking: showBooking(booking) });
  await mailCancelled(booking, { by: "parent", pending: booking.approval === "pending" });
}

/** PATCH /children/:id/bookings/:bookingId/lessons/:date/cancel: the parent cancels one lesson. */
export async function cancelLesson(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  const mine = { _id: { $eq: bookingId(req) }, childId: child._id, status: "active" };
  const found = await Booking.findOne(mine).lean();
  if (!found) throw new AppError(404, "Booking not found");

  const now = new Date();
  const { date, startsAt } = comingLesson(req, found, now);
  if (tooLate(res, startsAt, now)) return;

  const booking = await skipOnce(mine, { date, by: "parent" }, async (updated, session) => {
    await tellTeacher(updated, date, session);
    await tellParent(updated, date, session, "parent");
  });
  res.status(200).json({ status: "success", booking: showBooking(booking) });
  await mailCancelled(booking, { date, by: "parent" });
}

/**
 * PATCH /teacher/bookings/:bookingId/cancel: the teacher ends one of their weekly lessons, for
 * example before changing their hours (setAvailability refuses hours that leave a lesson out).
 */
export async function cancelMyBooking(req, res) {
  // Only the teacher's own active lesson: anything else is "not found"
  const mine = { _id: { $eq: bookingId(req) }, teacherId: req.user._id, status: "active" };
  const found = await Booking.findOne(mine).lean();
  if (!found) throw new AppError(404, "Booking not found");
  if (weeklyTooLate(res, found)) return;

  const booking = await endWeekly(mine, "teacher", async (ended, session) => {
    await tellParent(ended, null, session);
    await tellTeacher(ended, null, session, "teacher");
    await recordAudit({
      actor: req.user,
      action: "booking.cancelled",
      target: { type: "Booking", id: ended._id },
      session,
    });
  });
  if (!booking) throw new AppError(404, "Booking not found");
  res
    .status(200)
    .json({ status: "success", booking: showToTeacher(booking, await teacherZone(req.user._id)) });
  await mailCancelled(booking, { by: "teacher", pending: booking.approval === "pending" });
}

/** PATCH /teacher/bookings/:bookingId/lessons/:date/cancel: the teacher cancels one lesson. */
export async function cancelMyLesson(req, res) {
  const mine = { _id: { $eq: bookingId(req) }, teacherId: req.user._id, status: "active" };
  const found = await Booking.findOne(mine).lean();
  if (!found) throw new AppError(404, "Booking not found");

  const now = new Date();
  const { date, startsAt } = comingLesson(req, found, now);
  if (tooLate(res, startsAt, now)) return;

  const booking = await skipOnce(mine, { date, by: "teacher" }, async (updated, session) => {
    await tellParent(updated, date, session);
    await tellTeacher(updated, date, session, "teacher");
    await recordAudit({
      actor: req.user,
      action: "booking.cancelled",
      target: { type: "Booking", id: updated._id },
      meta: { reason: `one lesson, ${date}` },
      session,
    });
  });
  res
    .status(200)
    .json({ status: "success", booking: showToTeacher(booking, await teacherZone(req.user._id)) });
  await mailCancelled(booking, { date, by: "teacher" });
}
