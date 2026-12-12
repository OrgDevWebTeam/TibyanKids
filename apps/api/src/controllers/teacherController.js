// The teacher's side (BE-08): their weekly hours, their children and their bookings. Children are
// only ever reached through src/teaching/assignedChild.js (security gate 2).
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import AuditEvent from "../Models/AuditEvent.js";
import Booking from "../Models/Booking.js";
import Child from "../Models/Child.js";
import Family from "../Models/Family.js";
import Notification from "../Models/Notification.js";
import LearnerProfile from "../Models/LearnerProfile.js";
import TeacherAvailability from "../Models/TeacherAvailability.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import TeacherProfile from "../Models/TeacherProfile.js";
import User from "../Models/User.js";
import config from "../config/env.js";
import { recordAudit } from "../utils/audit.js";
import { inTransaction } from "../utils/inTransaction.js";
import { findAssignedChild, reachableChildren, teacherView } from "../teaching/assignedChild.js";
import { fitsIn, showWindow, toClock, toMinute } from "../teaching/weeklyTime.js";
import { invalidInput } from "../middlewares/validate.js";
import { pastLessonsQuerySchema } from "../validations/teacherValidation.js";
import { addDays, dayOf, startOfDay } from "../summaries/days.js";
import { pastLessons } from "../teaching/pastLessons.js";
import { showProfile } from "../teaching/teacherProfile.js";
import { linkIsTaken } from "../teaching/meetingLink.js";

// Past lessons: the default range, and the longest one a single request may ask for
const PAST_LESSON_DEFAULT_DAYS = 28;
const MAX_PAST_LESSON_DAYS = 90;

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
  // Only whether there is a link: a family gets the link itself from the room route
  hasMeetingLink: Boolean(booking.meetingUrl),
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
      meetingUrl: booking.meetingUrl ?? null,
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
            bookingId: cancelled._id,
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
  const found = await Booking.findOne(mine).select("childId").lean();
  // Security gate 2, as for the room
  if (!found || !(await findAssignedChild(req, found.childId))) {
    throw new AppError(404, "Booking not found");
  }

  const meetingUrl = req.body.url === null ? null : String(req.body.url);
  if (meetingUrl && (await linkIsTaken(meetingUrl, { exceptId: found._id }))) {
    throw new AppError(409, "This link is already used for another lesson. Make a new one");
  }
  const booking = await Booking.findOneAndUpdate(
    mine,
    { $set: { meetingUrl } },
    { returnDocument: "after", runValidators: true },
  );
  if (!booking) throw new AppError(404, "Booking not found");
  res.status(200).json({ status: "success", booking: { ...showBooking(booking), meetingUrl } });
}

/** GET /teacher/lessons/past: the teacher's lessons that already happened, newest first. */
export async function listPastLessons(req, res) {
  // 1. The range: checked by the schema, then the defaults, the order and the length
  const query = pastLessonsQuerySchema.safeParse(req.query);
  if (!query.success) return invalidInput(res, query.error.issues);

  const timeZone = config.familyTimeZone;
  const today = dayOf(new Date(), timeZone);
  const { from = addDays(today, -PAST_LESSON_DEFAULT_DAYS), to = today } = query.data;
  if (from > to) throw new AppError(400, "from must not be after to");
  if (addDays(from, MAX_PAST_LESSON_DAYS) < to) {
    throw new AppError(400, `At most ${MAX_PAST_LESSON_DAYS} days at a time`);
  }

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

  // 4. Each booking's past lessons, with the child's limited view
  const lessons = bookings.flatMap((booking) =>
    pastLessons(booking, { from, to }).map((lesson) => ({
      bookingId: booking._id,
      date: lesson.date,
      start: toClock(booking.start),
      end: toClock(booking.start + booking.minutes),
      startsAt: lesson.startsAt,
      opensAt: lesson.opensAt,
      endsAt: lesson.endsAt,
      child: teacherView(children.get(String(booking.childId))),
    })),
  );

  // 4b. Who joined: a room token for this booking while its room was open. The room routes write
  //     `lesson.joined` for every token, so the audit log already says who came.
  if (lessons.length > 0) {
    const joins = await AuditEvent.find({
      action: "lesson.joined",
      targetType: "Booking",
      targetId: { $in: bookings.map((booking) => booking._id) },
      createdAt: {
        $gte: new Date(Math.min(...lessons.map((lesson) => lesson.opensAt))),
        $lte: new Date(Math.max(...lessons.map((lesson) => lesson.endsAt))),
      },
    })
      .select("targetId actorRole createdAt")
      .lean();

    const joinsByBooking = Map.groupBy(joins, (join) => String(join.targetId));
    for (const lesson of lessons) {
      const inRoom = (joinsByBooking.get(String(lesson.bookingId)) ?? []).filter(
        (join) => join.createdAt >= lesson.opensAt && join.createdAt <= lesson.endsAt,
      );
      lesson.joined = {
        teacher: inRoom.some((join) => join.actorRole === "teacher"),
        // Through the parent's login, or the child's own (QR) login
        child: inRoom.some((join) => ["parent", "child"].includes(join.actorRole)),
      };
    }
  }

  // opensAt was only needed for the check above
  for (const lesson of lessons) delete lesson.opensAt;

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
    timeZone: availability?.timeZone ?? config.familyTimeZone,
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
