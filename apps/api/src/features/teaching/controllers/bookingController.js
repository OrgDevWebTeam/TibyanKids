// A parent books a weekly lesson for their child with one of the child's teachers (BE-08).
import { holdFamily, limitsOfFamily, overLimit } from "../../billing/services/planLimits.js";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import TeacherAvailability from "../models/TeacherAvailability.js";
import User from "../../accounts/models/User.js";
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { fitsIn, showWindow, toClock, toMinute, weeklyClash } from "../services/weeklyTime.js";
import { showBooking } from "./teacherController.js";
import { profileSummaries, showProfile } from "../services/teacherProfile.js";
import { busySlots, freeSlots, nextFreeSlot } from "../services/nextFreeSlot.js";
import GroupSession from "../models/GroupSession.js";
import { addDays, dayOf, instantAt } from "../../../shared/days.js";
import { weekdayOf } from "../../tasks/services/planDay.js";
import { inZone } from "../services/teacherZone.js";

const WEEK_AHEAD_MS = 8 * 24 * 60 * 60 * 1000;

/** The teacher's group sessions of the coming week: the teacher is busy then, for one-to-ones too. */
async function groupSessionsOf(teacherId, now = new Date()) {
  return GroupSession.find({
    teacherId,
    status: "active",
    endsAt: { $gt: now },
    startsAt: { $lt: new Date(now.getTime() + WEEK_AHEAD_MS) },
  })
    .select("startsAt endsAt")
    .lean();
}
import { familyZone } from "../../../shared/familyZone.js";
import { mailRequested } from "../services/lessonMails.js";
import { tellNewBooking } from "../services/teacherNotices.js";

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
  const assignments = await TeacherAssignment.find({ childId, status: "active" })
    .sort({ startedAt: 1, _id: 1 })
    .lean();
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
 * The teachers a parent can book for this child: the child's own teachers, and every other active
 * teacher who has set weekly hours. There is no admin step: once the first session with one of the
 * others starts, the child is assigned to that teacher (src/features/teaching/services/assignAtStart.js).
 * `assignment` is null for a teacher the child does not have yet. Without a child, it is every
 * active teacher with weekly hours.
 */
export async function bookableTeachers(childId) {
  const assigned = childId ? await activeTeachers(childId) : [];
  const mine = new Set(assigned.map(({ teacher }) => String(teacher._id)));
  const withHours = await TeacherAvailability.find({ "windows.0": { $exists: true } })
    .select("teacherId")
    .lean();
  const others = await User.find({
    _id: { $in: withHours.map((a) => a.teacherId).filter((id) => !mine.has(String(id))) },
    role: "teacher",
    status: "active",
  })
    .select("name")
    .sort({ name: 1 })
    .lean();
  return [...assigned, ...others.map((teacher) => ({ assignment: null, teacher }))];
}

const weeklyLessons = (query) =>
  Booking.find({ ...query, status: "active" })
    .select("weekday start timeZone")
    .lean();

/**
 * The teachers this child can book, each with the details of their card, their weekly hours, the times already
 * taken and the times this child can still book. Taken times say nothing about who booked them.
 * Hours are in the teacher's time zone; `startsAt` of a free slot is an instant, to show in the
 * family's (`familyTimeZone`).
 */
export async function listChildTeachers(req, res) {
  await sendTeachers(req, res, await myActiveChild(req));
}

/**
 * GET /families/me/teachers: the same, for a parent to look at before they have a child. A lesson is
 * always a child's, so none can be booked from here.
 */
export async function listFamilyTeachers(req, res) {
  await sendTeachers(req, res, null);
}

async function sendTeachers(req, res, child) {
  const teachers = [];
  // A child has one lesson at a time, so their lessons with other teachers are not free either
  const own = child ? await weeklyLessons({ childId: child._id }) : [];
  const assigned = await bookableTeachers(child?._id);
  const summaryOf = await profileSummaries(assigned.map(({ teacher }) => teacher._id));
  for (const { teacher } of assigned) {
    const availability = await TeacherAvailability.findOne({ teacherId: teacher._id }).lean();
    const timeZone = availability?.timeZone ?? settings.timeZone;
    const here = (lesson) => inZone(lesson, timeZone);
    const taken = (await weeklyLessons({ teacherId: teacher._id }))
      .map(here)
      .sort((a, b) => a.weekday - b.weekday || a.start - b.start);
    const week = {
      windows: availability?.windows ?? [],
      timeZone,
      taken: [...taken, ...own.map(here)],
      blocked: await groupSessionsOf(teacher._id),
      minutes: config.bookingMinutes,
    };
    teachers.push({
      id: teacher._id,
      name: teacher.name ?? null,
      ...summaryOf(teacher._id),
      timeZone,
      windows: (availability?.windows ?? []).map(showWindow),
      taken: taken.map(({ weekday, start }) => ({ weekday, start: toClock(start) })),
      freeSlots: freeSlots(week),
      // Inside the teacher's hours but taken (a lesson, a group session, or this child's own
      // lesson): shown as busy, so the parent sees the teacher is not free then
      busySlots: busySlots(week),
    });
  }
  res.status(200).json({
    status: "success",
    // How long the live lesson lasts: what the parent is shown. Each lesson takes a slot of
    // `slotMinutes` in the teacher's week, so the teacher is busy for all of it.
    bookingMinutes: settings.lessonMinutes,
    slotMinutes: config.bookingMinutes,
    familyTimeZone: familyZone(req.family),
    teachers,
  });
}

/**
 * GET /children/:id/teachers/:teacherId/profile: the profile of one of the teachers this child can
 * book, with the soonest free slot, for the parent to read before booking. Any other teacher is
 * "not found". The id is only compared with those teachers' ids, never put in a query.
 */
export async function getChildTeacherProfile(req, res) {
  await sendTeacherProfile(req, res, await myActiveChild(req));
}

/** GET /families/me/teachers/:teacherId/profile: the same, before the family has a child. */
export async function getFamilyTeacherProfile(req, res) {
  await sendTeacherProfile(req, res, null);
}

async function sendTeacherProfile(req, res, child) {
  const teacherId = String(req.params.teacherId);
  const found = (await bookableTeachers(child?._id)).find(
    ({ teacher }) => String(teacher._id) === teacherId,
  );
  if (!found) throw new AppError(404, "Teacher not found");

  const [profile, availability, taken, blocked] = await Promise.all([
    showProfile(found.teacher),
    TeacherAvailability.findOne({ teacherId: found.teacher._id }).lean(),
    // Both sides: the teacher's lessons and the child's (a child has one lesson at a time)
    weeklyLessons({
      $or: [{ teacherId: found.teacher._id }, ...(child ? [{ childId: child._id }] : [])],
    }),
    groupSessionsOf(found.teacher._id),
  ]);

  // "Monday 16:00" means that time in the teacher's time zone, so the slot says which one
  const timeZone = availability?.timeZone ?? settings.timeZone;
  const slot = nextFreeSlot({
    windows: availability?.windows ?? [],
    timeZone,
    taken: taken.map((lesson) => inZone(lesson, timeZone)),
    blocked,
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

export async function createBooking(req, res) {
  const child = await myActiveChild(req);
  const limits = await limitsOfFamily(child.familyId);
  await assertSessionsLeft(child, limits);
  const teacherId = String(req.body.teacherId);
  const slot = {
    weekday: Number(req.body.weekday),
    start: toMinute(req.body.start),
    minutes: config.bookingMinutes,
  };

  const match = (await bookableTeachers(child._id)).find(
    ({ teacher }) => String(teacher._id) === teacherId,
  );
  if (!match) throw new AppError(404, "This child has no such teacher");

  // Book offers the teacher's free hours; Pick another time takes any time the parent types, every
  // 5 minutes. Either way the lesson takes the teacher's whole slot (an hour) from its start.
  if (slot.start % START_STEP_MINUTES !== 0) {
    throw new AppError(400, `Lessons start on a multiple of ${START_STEP_MINUTES} minutes`);
  }
  const availability = await TeacherAvailability.findOne({ teacherId: match.teacher._id }).lean();
  const timeZone = availability?.timeZone ?? settings.timeZone;
  // The teacher moved since the parent read the times: this hour is another moment now
  if (req.body.timeZone && req.body.timeZone !== timeZone) {
    throw new AppError(409, "The teacher's times have changed. Read them again");
  }
  const clashes = async (except) =>
    (
      await Booking.find({
        status: "active",
        _id: { $ne: except },
        $or: [{ teacherId: match.teacher._id }, { childId: child._id }],
      })
        .select("weekday start timeZone")
        .lean()
    ).some((lesson) => weeklyClash(inZone(lesson, timeZone), slot, slot.minutes));
  if (await clashes(null)) throw new AppError(409, "This time is already taken");
  // A time outside the teacher's weekly hours is allowed: it is a request the teacher accepts or
  // declines, as every booking is. The times they are taken stay refused, below.
  const outsideHours = !fitsIn(availability?.windows ?? [], slot);
  // The first lesson: the date the parent picked, else the next one. On the weekday, still to come,
  // and not too far ahead
  const startsOn = firstLessonDate(slot, timeZone, req.body.startsOn);
  // It must not fall during one of the teacher's group sessions
  const firstStart = instantAt(startsOn, slot.start, timeZone);
  const clash = await GroupSession.exists({
    teacherId: match.teacher._id,
    status: "active",
    startsAt: { $lt: new Date(firstStart.getTime() + slot.minutes * MINUTE_MS) },
    endsAt: { $gt: firstStart },
  });
  if (clash) throw new AppError(409, "This time is already taken");

  // The subject has to be one the teacher gives
  const { subjects } = (await profileSummaries([match.teacher._id]))(match.teacher._id);
  if (req.body.subject && subjects.length > 0 && !subjects.includes(req.body.subject)) {
    throw new AppError(409, "The teacher does not teach this subject");
  }
  const subject = req.body.subject ?? (subjects.length === 1 ? subjects[0] : null);

  let booking;
  try {
    const request = {
      familyId: child.familyId,
      childId: child._id,
      teacherId: match.teacher._id,
      // Null for a teacher the child does not have yet: assigned when the first session starts
      assignmentId: match.assignment?._id ?? null,
      ...slot,
      // Only the date the parent picked: left out, the lessons start from the booking on
      startsOn: req.body.startsOn ?? null,
      // The live lesson; its slot (`slot.minutes`) stays the teacher's, as the start grid shows
      minutes: settings.lessonMinutes,
      timeZone,
      outsideHours,
      // A request until the teacher accepts it (acceptBooking), holding the time meanwhile
      approval: "pending",
      subject,
      topic: req.body.topic === null ? null : String(req.body.topic),
      parentNote: req.body.parentNote === null ? null : String(req.body.parentNote),
      bookedBy: req.user._id,
    };
    // Counted again with the family held, so two requests at the same moment cannot both have the
    // plan's last session
    booking = await inTransaction(async (dbSession) => {
      await holdFamily(child.familyId, dbSession);
      await assertSessionsLeft(child, limits, dbSession);
      const [made] = await Booking.create([request], { session: dbSession });
      return made;
    });
  } catch (error) {
    if (error.code === 11000) throw new AppError(409, "This time is already taken");
    throw error;
  }

  // Two requests for times that overlap at the same moment: neither stays, each parent tries again
  if (await clashes(booking._id)) {
    await Booking.deleteOne({ _id: booking._id });
    throw new AppError(409, "This time is already taken");
  }

  // The assignment may have ended while this was being booked: then the booking goes too
  if (
    match.assignment &&
    !(await TeacherAssignment.exists({ _id: match.assignment._id, status: "active" }))
  ) {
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

  // The parent is emailed when the teacher answers (bookingRequestController.js)
  res.status(201).json({ status: "success", booking: showBooking(booking) });
  await mailRequested(booking);
}
