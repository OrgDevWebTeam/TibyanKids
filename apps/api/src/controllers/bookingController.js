// A parent books a weekly lesson for their child with one of the child's teachers (BE-08).
import AppError from "../utils/AppError.js";
import Booking from "../Models/Booking.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import User from "../Models/User.js";
import config from "../config/env.js";
import { settings } from "../config/platformSettings.js";
import { findMyChild } from "../utils/findMyChild.js";
import { fitsIn, showWindow, toClock, toMinute } from "../teaching/weeklyTime.js";
import { PARENT_NOTICE_HOURS } from "./lessonCancelController.js";
import { showBooking } from "./teacherController.js";
import { profileSummaries, showProfile } from "../teaching/teacherProfile.js";
import { freeSlots, nextFreeSlot } from "../teaching/nextFreeSlot.js";
import { familyZone } from "../utils/familyZone.js";
import { tellNewBooking } from "../teaching/teacherNotices.js";
import { mailer } from "../utils/mailer.js";
import { lessonWindow } from "../teaching/lessonRoom.js";

export async function myActiveChild(req) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }
  return child;
}

/** The child's active assignments whose teachers are active, with the teachers' names. */
export async function activeTeachers(childId) {
  const assignments = await TeacherAssignment.find({ childId, status: "active" }).lean();
  const teachers = await User.find({
    _id: { $in: assignments.map((a) => a.teacherId) },
    role: "teacher",
    status: "active",
  })
    .select("name")
    .lean();
  const byId = new Map(teachers.map((teacher) => [String(teacher._id), teacher]));
  return assignments
    .filter((assignment) => byId.has(String(assignment.teacherId)))
    .map((assignment) => ({ assignment, teacher: byId.get(String(assignment.teacherId)) }));
}

/**
 * The child's teachers, each with the details of their card, their weekly hours, the times already
 * taken and the times this child can still book. Taken times say nothing about who booked them.
 * Hours are in the teacher's time zone; `startsAt` of a free slot is an instant, to show in the
 * family's (`familyTimeZone`).
 */
export async function listChildTeachers(req, res) {
  const child = await myActiveChild(req);
  const teachers = [];
  // A child has one lesson at a time, so their lessons with other teachers are not free either
  const own = await Booking.find({ childId: child._id, status: "active" })
    .select("weekday start")
    .lean();
  const assigned = await activeTeachers(child._id);
  const summaryOf = await profileSummaries(assigned.map(({ teacher }) => teacher._id));
  for (const { teacher } of assigned) {
    const availability = await TeacherAvailability.findOne({ teacherId: teacher._id }).lean();
    const taken = await Booking.find({ teacherId: teacher._id, status: "active" })
      .select("weekday start")
      .sort({ weekday: 1, start: 1 })
      .lean();
    const timeZone = availability?.timeZone ?? settings.timeZone;
    teachers.push({
      id: teacher._id,
      name: teacher.name ?? null,
      ...summaryOf(teacher._id),
      timeZone,
      windows: (availability?.windows ?? []).map(showWindow),
      taken: taken.map(({ weekday, start }) => ({ weekday, start: toClock(start) })),
      freeSlots: freeSlots({
        windows: availability?.windows ?? [],
        timeZone,
        taken: [...taken, ...own],
        minutes: config.bookingMinutes,
      }),
    });
  }
  res.status(200).json({
    status: "success",
    bookingMinutes: config.bookingMinutes,
    familyTimeZone: familyZone(req.family),
    teachers,
  });
}

/**
 * GET /children/:id/teachers/:teacherId/profile: the profile of one of the child's assigned
 * teachers, with the soonest free slot, for the parent to read before booking. Any other teacher is "not found". The id is
 * only compared with the assigned teachers' ids, never put in a query.
 */
export async function getChildTeacherProfile(req, res) {
  const child = await myActiveChild(req);
  const teacherId = String(req.params.teacherId);
  const found = (await activeTeachers(child._id)).find(
    ({ teacher }) => String(teacher._id) === teacherId,
  );
  if (!found) throw new AppError(404, "Teacher not found");

  const [profile, availability, taken] = await Promise.all([
    showProfile(found.teacher),
    TeacherAvailability.findOne({ teacherId: found.teacher._id }).lean(),
    // Both sides: the teacher's lessons and the child's (a child has one lesson at a time)
    Booking.find({
      status: "active",
      $or: [{ teacherId: found.teacher._id }, { childId: child._id }],
    })
      .select("weekday start")
      .lean(),
  ]);

  // "Monday 16:00" means that time in the teacher's time zone, so the slot says which one
  const timeZone = availability?.timeZone ?? settings.timeZone;
  const slot = nextFreeSlot({
    windows: availability?.windows ?? [],
    timeZone,
    taken,
    minutes: config.bookingMinutes,
  });

  res.status(200).json({
    status: "success",
    familyTimeZone: familyZone(req.family),
    teacher: {
      ...profile,
      // The soonest time this child could book with this teacher, or null
      nextFreeSlot: slot && { ...slot, timeZone },
    },
  });
}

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
      teacher: { id: booking.teacherId, name: names.get(String(booking.teacherId)) ?? null },
    })),
  });
}

export async function createBooking(req, res) {
  const child = await myActiveChild(req);
  const teacherId = String(req.body.teacherId);
  const slot = {
    weekday: Number(req.body.weekday),
    start: toMinute(req.body.start),
    minutes: config.bookingMinutes,
  };

  const match = (await activeTeachers(child._id)).find(
    ({ teacher }) => String(teacher._id) === teacherId,
  );
  if (!match) throw new AppError(404, "This child has no such teacher");

  // Lessons start on a multiple of their length, so two of them can never overlap (Booking.js)
  if (slot.start % slot.minutes !== 0) {
    throw new AppError(400, `Lessons start every ${slot.minutes} minutes from midnight`);
  }
  const availability = await TeacherAvailability.findOne({ teacherId: match.teacher._id }).lean();
  if (!fitsIn(availability?.windows ?? [], slot)) {
    throw new AppError(409, "The teacher is not available at this time");
  }

  // The subject has to be one the teacher gives
  const { subjects } = (await profileSummaries([match.teacher._id]))(match.teacher._id);
  if (req.body.subject && subjects.length > 0 && !subjects.includes(req.body.subject)) {
    throw new AppError(409, "The teacher does not teach this subject");
  }
  const subject = req.body.subject ?? (subjects.length === 1 ? subjects[0] : null);

  let booking;
  try {
    booking = await Booking.create({
      familyId: child.familyId,
      childId: child._id,
      teacherId: match.teacher._id,
      assignmentId: match.assignment._id,
      ...slot,
      timeZone: availability.timeZone,
      subject,
      topic: req.body.topic === null ? null : String(req.body.topic),
      bookedBy: req.user._id,
    });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, "This time is already taken");
    throw error;
  }

  // The assignment may have ended while this was being booked: then the booking goes too
  if (!(await TeacherAssignment.exists({ _id: match.assignment._id, status: "active" }))) {
    await Booking.updateOne(
      { _id: booking._id, status: "active" },
      { $set: { status: "cancelled", cancelledAt: new Date(), cancelReason: "assignment_ended" } },
    );
    throw new AppError(404, "This child has no such teacher");
  }

  try {
    await tellNewBooking(booking, child);
  } catch (error) {
    // The lesson is booked all the same
    console.error(`Notice for booking ${booking._id} failed: ${error.message}`);
  }

  res.status(201).json({ status: "success", booking: showBooking(booking) });

  // After the answer: the lesson is booked whatever happens to the email, and the parent never waits
  try {
    const parent = await User.findById(req.user._id).select("email").lean();
    await mailer.sendLessonBookedEmail({
      to: parent.email,
      bookingId: booking._id,
      teacherName: match.teacher.name,
      startsAt: lessonWindow(booking).startsAt,
      minutes: booking.minutes,
      topic: booking.topic,
      timeZone: familyZone(req.family),
      cancelHours: PARENT_NOTICE_HOURS,
    });
  } catch (error) {
    // The id only: an address is personal data
    console.error(`Email for booking ${booking._id} failed: ${error.message}`);
  }
}
