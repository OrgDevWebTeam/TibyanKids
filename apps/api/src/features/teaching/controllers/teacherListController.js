import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import TeacherAvailability from "../models/TeacherAvailability.js";
import config from "../../../shared/settings/env.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { showWindow, toClock } from "../services/weeklyTime.js";
import { profileSummaries, showProfile } from "../services/teacherProfile.js";
import { busySlots, freeSlots, nextFreeSlot } from "../services/nextFreeSlot.js";
import GroupSession from "../models/GroupSession.js";
import { inZone } from "../services/teacherZone.js";
import { familyZone } from "../../../shared/familyZone.js";
import { myActiveChild, bookableTeachers } from "../services/bookableTeachers.js";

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
