// A parent's booking is a request until the teacher answers it (Reserved sessions). Accepting
// gives the session its title and its Google Meet link, with a note for the parent if the teacher
// wants; declining frees the time. The parent is told either way.
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import User from "../../accounts/models/User.js";
import { findBookedChild } from "../services/assignedChild.js";
import { syncPlanLessonsSafely } from "../services/planLessons.js";
import { lessonWindow } from "../services/lessonRoom.js";
import { mailAccepted, mailDeclined } from "../services/lessonMails.js";
import { linkIsTaken } from "../services/meetingLink.js";
import { shortDayAndTime } from "../services/teacherNotices.js";
import { familyZone } from "../../../shared/familyZone.js";
import { teacherZone } from "../services/teacherZone.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { mailer } from "../../../shared/email/mailer.js";
import { CANCEL_CLOSES_MINUTES } from "./lessonCancelController.js";
import { showToTeacher } from "../services/showBooking.js";

/** The teacher's pending request, with the child they may see, or a 404. */
async function myRequest(req) {
  if (!mongoose.isValidObjectId(req.params.bookingId)) throw new AppError(404, "Booking not found");
  const booking = await Booking.findOne({
    _id: { $eq: String(req.params.bookingId) },
    teacherId: req.user._id,
    status: "active",
    approval: "pending",
  }).lean();
  // Security gate 2, as for the room
  const found = booking && (await findBookedChild(req, booking));
  if (!found) throw new AppError(404, "Booking request not found");
  return { booking, child: found.child };
}

/**
 * PATCH /teacher/bookings/:bookingId/accept: the session's title and Google Meet link (both
 * needed), and a note for the parent if the teacher writes one.
 */
export async function acceptBooking(req, res) {
  const { booking, child } = await myRequest(req);
  const meetingUrl = String(req.body.url);
  if (await linkIsTaken(meetingUrl, { exceptId: booking._id })) {
    throw new AppError(409, "This link is already used for another lesson. Make a new one");
  }
  const note = req.body.note ? String(req.body.note) : null;

  const saved = await Booking.findOneAndUpdate(
    { _id: booking._id, status: "active", approval: "pending" },
    {
      $set: {
        approval: "accepted",
        acceptedAt: new Date(),
        title: String(req.body.title),
        meetingUrl,
        acceptNote: note,
      },
    },
    { returnDocument: "after", runValidators: true },
  ).lean();
  if (!saved) throw new AppError(404, "Booking request not found");
  // The plan may have no session left this month: then the first lesson is next month's
  await syncPlanLessonsSafely(saved.familyId);
  const accepted = (await Booking.findById(saved._id).lean()) ?? saved;

  const family = await Family.findById(accepted.familyId).select("parentId timeZone").lean();
  const { startsAt } = lessonWindow(accepted);
  const when = shortDayAndTime(startsAt, familyZone(family));
  try {
    await Notification.create({
      userId: family.parentId,
      familyId: accepted.familyId,
      childId: accepted.childId,
      bookingId: accepted._id,
      type: "lesson_accepted",
      title: {
        en: `${child.name}: the teacher accepted the lesson "${accepted.title}", from ${when.en}.`.slice(
          0,
          200,
        ),
        ar: `${child.name}: قبل المعلم درس "${accepted.title}"، ابتداءً من ${when.ar}.`.slice(
          0,
          200,
        ),
      },
      ...(note && { details: { en: note.slice(0, 300), ar: note.slice(0, 300) } }),
    });
  } catch (error) {
    console.error(`Notice for accepted booking ${accepted._id} failed: ${error.message}`);
  }

  const shown = showToTeacher(accepted, await teacherZone(accepted.teacherId));
  res.status(200).json({
    status: "success",
    booking: { ...shown, meetingUrl: accepted.meetingUrl },
  });

  // After the answer: the lesson is on whatever happens to the email
  try {
    const parent = await User.findById(accepted.bookedBy).select("email").lean();
    const teacher = await User.findById(accepted.teacherId).select("name").lean();
    await mailer.sendLessonBookedEmail({
      to: parent.email,
      bookingId: accepted._id,
      teacherName: teacher?.name,
      startsAt,
      minutes: accepted.minutes,
      topic: accepted.title,
      timeZone: familyZone(family),
      cancelMinutes: CANCEL_CLOSES_MINUTES,
    });
  } catch (error) {
    // The id only: an address is personal data
    console.error(`Email for booking ${accepted._id} failed: ${error.message}`);
  }
  await mailAccepted(accepted);
}

/** PATCH /teacher/bookings/:bookingId/decline: the time is free again and the parent is told. */
export async function declineBooking(req, res) {
  const { booking, child } = await myRequest(req);
  const family = await Family.findById(booking.familyId).select("parentId").lean();

  const declined = await inTransaction(async (session) => {
    const done = await Booking.findOneAndUpdate(
      { _id: booking._id, status: "active", approval: "pending" },
      { $set: { status: "cancelled", cancelledAt: new Date(), cancelReason: "declined" } },
      { returnDocument: "after", session },
    );
    if (!done) return null;

    await Notification.create(
      [
        {
          userId: family.parentId,
          familyId: booking.familyId,
          childId: booking.childId,
          bookingId: booking._id,
          type: "lesson_cancelled",
          title: {
            en: `${child.name}: the teacher could not take this lesson time. Please pick another one.`,
            ar: `${child.name}: لم يتمكن المعلم من قبول هذا الموعد. يرجى اختيار موعد آخر.`,
          },
        },
      ],
      { session },
    );
    return done;
  });
  if (!declined) throw new AppError(404, "Booking request not found");
  const shown = showToTeacher(declined, await teacherZone(declined.teacherId));
  res.status(200).json({ status: "success", booking: shown });
  await mailDeclined(declined);
}
