// A parent books a weekly lesson for their child with one of the child's teachers (BE-08).
import { holdFamily, limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TeacherAvailability from "../models/TeacherAvailability.js";
import User from "../../accounts/models/User.js";
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { fitsIn, toMinute, weeklyClash } from "../services/weeklyTime.js";
import { showBooking } from "../services/showBooking.js";
import { profileSummaries } from "../services/teacherProfile.js";
import GroupSession from "../models/GroupSession.js";
import { addDays, dayOf, instantAt } from "../../../shared/days.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { inZone } from "../services/teacherZone.js";
import { familyZone } from "../../../shared/familyZone.js";
import { mailRequested } from "../services/lessonMails.js";
import { tellNewBooking } from "../services/teacherNotices.js";
import { myActiveChild, bookableTeachers } from "../services/bookableTeachers.js";

export async function listChildBookings(req, res) {
  const child = await myActiveChild(req);
  const bookings = await Booking.find({ childId: child._id, status: "active" })
    .sort({ weekday: 1, start: 1 })
    .lean();
  const teachers = await User.find({ _id: { $in: bookings.map((item) => item.teacherId) } })
    .select("name")
    .lean();
  const names = new Map(teachers.map((teacher) => [String(teacher._id), teacher.name ?? null]));
  res.status(200).json({
    status: "success",
    familyTimeZone: familyZone(req.family),
    bookings: bookings.map((booking) => ({
      ...showBooking(booking),
      // Written about the child, so not for the child's own login
      ...(req.user.role === "child" && { parentNote: null }),
      teacher: { id: booking.teacherId, name: names.get(String(booking.teacherId)) ?? null },
    })),
  });
}

const MINUTE_MS = 60 * 1000;

// A lesson the parent types the time of starts on a multiple of this
const START_STEP_MINUTES = 5;

// How far ahead a parent can pick the first lesson, as the calendar of Pick another time allows
export const BOOK_AHEAD_DAYS = 90;

/**
 * The date of the first lesson of a weekly slot, in the teacher's time zone: `picked` when it is on
 * the slot's weekday, still to come and within BOOK_AHEAD_DAYS, else 400 or 409. Left out: the next
 * date the slot is still to come.
 */
function firstLessonDate(slot, timeZone, picked, now = new Date()) {
  const today = dayOf(now, timeZone);
  const startsAt = (date) => instantAt(date, slot.start, timeZone);
  if (picked === undefined) {
    for (let offset = 0; offset <= 7; offset += 1) {
      const date = addDays(today, offset);
      if (weekdayOf(date) === slot.weekday && startsAt(date) > now) return date;
    }
  }
  if (weekdayOf(picked) !== slot.weekday) {
    throw new AppError(400, "The first lesson date is not on the lesson's weekday");
  }
  if (startsAt(picked) <= now || picked > addDays(today, BOOK_AHEAD_DAYS)) {
    throw new AppError(409, "The first lesson must be within the next 90 days");
  }
  return picked;
}

// A weekly lesson is at least this many a month
const LESSONS_A_MONTH = 4;

/** Whether the plan's one-to-one sessions a month leave room for another weekly lesson. */
export async function hasSessionsLeft(child, { oneToOne, shared }, dbSession = null) {
  if (oneToOne === null) return true;
  const booked = await Booking.countDocuments({
    status: "active",
    ...(shared ? { familyId: child.familyId } : { childId: child._id }),
  }).session(dbSession);
  return booked * LESSONS_A_MONTH < oneToOne;
}

/** 409 when the lessons booked already use up the plan's one-to-one sessions a month. */
async function assertSessionsLeft(child, limits, dbSession) {
  if (!(await hasSessionsLeft(child, limits, dbSession)))
    throw overLimit("The plan has no one-to-one session left");
}

const TAKEN = "This time is already taken";

/** Whether the time crosses another weekly lesson of the teacher or the child. */
async function crossesALesson({ teacherId, childId, slot, timeZone, except = null }) {
  const lessons = await Booking.find({
    status: "active",
    _id: { $ne: except },
    $or: [{ teacherId }, { childId }],
  })
    .select("weekday start timeZone")
    .lean();
  return lessons.some((lesson) => weeklyClash(inZone(lesson, timeZone), slot, slot.minutes));
}

/** Refuses a first lesson that falls during one of the teacher's group sessions. */
async function assertNoGroupSession(teacherId, startsOn, slot, timeZone) {
  const start = instantAt(startsOn, slot.start, timeZone);
  const clash = await GroupSession.exists({
    teacherId,
    status: "active",
    startsAt: { $lt: new Date(start.getTime() + slot.minutes * MINUTE_MS) },
    endsAt: { $gt: start },
  });
  if (clash) throw new AppError(409, TAKEN);
}

/** The lesson's subject: one the teacher gives, or the only one they give, or null. */
async function subjectOf(wanted, teacherId) {
  const { subjects } = (await profileSummaries([teacherId]))(teacherId);
  if (wanted && subjects.length > 0 && !subjects.includes(wanted)) {
    throw new AppError(409, "The teacher does not teach this subject");
  }
  return wanted ?? (subjects.length === 1 ? subjects[0] : null);
}

/** Saves the request, with the family held so two at the same moment cannot share the last session. */
async function saveBooking(request, child, limits) {
  try {
    return await inTransaction(async (dbSession) => {
      await holdFamily(child.familyId, dbSession);
      await assertSessionsLeft(child, limits, dbSession);
      const [made] = await Booking.create([request], { session: dbSession });
      return made;
    });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, TAKEN);
    throw error;
  }
}

/** Takes the booking back when the assignment ended while it was being made. */
async function assertStillAssigned(booking, assignment) {
  if (!assignment) return;
  if (await TeacherAssignment.exists({ _id: assignment._id, status: "active" })) return;
  await Booking.updateOne(
    { _id: booking._id, status: "active" },
    { $set: { status: "cancelled", cancelledAt: new Date(), cancelReason: "assignment_ended" } },
  );
  throw new AppError(404, "This child has no such teacher");
}

/** Tells the teacher; the lesson is booked also when that fails. */
async function tellTeacher(booking, child) {
  try {
    await tellNewBooking(booking, child);
  } catch (error) {
    console.error(`Notice for booking ${booking._id} failed: ${error.message}`);
  }
}

/** A parent asks for a weekly lesson: it holds the time until the teacher accepts or declines it. */
export async function createBooking(req, res) {
  const { body } = req;
  const child = await myActiveChild(req);
  const limits = await limitsOfFamily(child.familyId);
  await assertSessionsLeft(child, limits);

  const slot = {
    weekday: Number(body.weekday),
    start: toMinute(body.start),
    minutes: config.bookingMinutes,
  };
  const match = (await bookableTeachers(child._id)).find(
    ({ teacher }) => String(teacher._id) === String(body.teacherId),
  );
  if (!match) throw new AppError(404, "This child has no such teacher");
  const teacherId = match.teacher._id;
  if (slot.start % START_STEP_MINUTES !== 0) {
    throw new AppError(400, `Lessons start on a multiple of ${START_STEP_MINUTES} minutes`);
  }

  const availability = await TeacherAvailability.findOne({ teacherId }).lean();
  const timeZone = availability?.timeZone ?? settings.timeZone;
  // The teacher moved since the parent read the times: this hour is another moment now
  if (body.timeZone && body.timeZone !== timeZone) {
    throw new AppError(409, "The teacher's times have changed. Read them again");
  }
  const time = { teacherId, childId: child._id, slot, timeZone };
  if (await crossesALesson(time)) throw new AppError(409, TAKEN);
  const firstDate = firstLessonDate(slot, timeZone, body.startsOn);
  await assertNoGroupSession(teacherId, firstDate, slot, timeZone);

  const request = {
    familyId: child.familyId,
    childId: child._id,
    teacherId,
    // Null for a teacher the child does not have yet: assigned when the first session starts
    assignmentId: match.assignment?._id ?? null,
    ...slot,
    // Only the date the parent picked: left out, the lessons start from the booking on
    startsOn: body.startsOn ?? null,
    // The live lesson; its slot (`slot.minutes`) stays the teacher's, as the start grid shows
    minutes: settings.lessonMinutes,
    timeZone,
    // Allowed: the teacher accepts or declines the time, as every booking
    outsideHours: !fitsIn(availability?.windows ?? [], slot),
    approval: "pending",
    subject: await subjectOf(body.subject, teacherId),
    topic: body.topic === null ? null : String(body.topic),
    parentNote: body.parentNote === null ? null : String(body.parentNote),
    bookedBy: req.user._id,
  };
  const booking = await saveBooking(request, child, limits);

  // Two requests for times that overlap at the same moment: neither stays, each parent tries again
  if (await crossesALesson({ ...time, except: booking._id })) {
    await Booking.deleteOne({ _id: booking._id });
    throw new AppError(409, TAKEN);
  }
  await assertStillAssigned(booking, match.assignment);
  await tellTeacher(booking, child);

  // The parent is emailed when the teacher answers (bookingRequestController.js)
  res.status(201).json({ status: "success", booking: showBooking(booking) });
  await mailRequested(booking);
}
