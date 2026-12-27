// The Google Meet link of a lesson, given out only around its time: POST
// /children/:id/bookings/:bookingId/room for the family's side and
// POST /teacher/bookings/:bookingId/room for the teacher. Families get the link nowhere else: not in
// a list, a notification or an email.
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import ConsentRecord from "../../accounts/models/ConsentRecord.js";
import TeacherAssignment from "../models/TeacherAssignment.js";
import User from "../../accounts/models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { findMyChild } from "../../../shared/security/findMyChild.js";
import { findBookedChild } from "../services/assignedChild.js";
import { OPENS_EARLY_MINUTES, lessonWindow } from "../services/lessonRoom.js";

/** The booking's id from the address, or 404. */
const bookingId = (req) => {
  if (!mongoose.isValidObjectId(req.params.bookingId)) throw new AppError(404, "Booking not found");
  return String(req.params.bookingId);
};

/** Gives the meeting link and audits it, or 409 when it is too early or there is none. */
export async function giveRoom(req, res, { window, meetingUrl, target }) {
  if (!window) throw new AppError(409, "This session is over");
  if (!window.open) {
    return res.status(409).json({
      status: "fail",
      error: "room_closed",
      message: `The link is ready ${OPENS_EARLY_MINUTES} minutes before the lesson`,
      opensAt: window.opensAt,
    });
  }
  if (!meetingUrl) {
    return res.status(409).json({
      status: "fail",
      error: "no_link",
      message: "The teacher has not added the meeting link yet",
    });
  }

  // Joining a lesson with a child is sensitive access: no link without its audit event
  await recordAudit({ actor: req.user, action: "lesson.joined", target });
  const { opensAt, startsAt, closesAt } = window;
  res.status(200).json({
    status: "success",
    room: { provider: "google_meet", url: meetingUrl, opensAt, startsAt, closesAt },
  });
}

/** Gives the meeting link when the lesson's room is open. */
const bookingRoom = (req, res, booking) =>
  giveRoom(req, res, {
    window: lessonWindow(booking),
    meetingUrl: booking.meetingUrl,
    target: { type: "Booking", id: booking._id },
  });

/** The lesson's room, for the parent and the child. */
export async function parentRoom(req, res) {
  const child = await findMyChild(req);
  if (!child) throw new AppError(404, "Child not found");
  if (child.status !== "active" || !(await ConsentRecord.hasActiveConsent(child._id))) {
    throw new AppError(403, "Active consent is required");
  }

  const booking = await Booking.findOne({
    _id: { $eq: bookingId(req) },
    childId: child._id,
    status: "active",
    // A request the teacher has not accepted has no room yet
    approval: { $ne: "pending" },
  }).lean();
  // The lesson's teacher must still be active, and still assigned once the child has been
  const live =
    booking &&
    (!booking.assignmentId ||
      (await TeacherAssignment.exists({ _id: booking.assignmentId, status: "active" }))) &&
    (await User.exists({ _id: booking.teacherId, role: "teacher", status: "active" }));
  if (!live) throw new AppError(404, "Booking not found");

  return bookingRoom(req, res, booking);
}

/** The lesson's room, for the teacher. */
export async function teacherRoom(req, res) {
  const booking = await Booking.findOne({
    _id: { $eq: bookingId(req) },
    teacherId: req.user._id,
    status: "active",
    approval: { $ne: "pending" },
  }).lean();
  // Security gate 2: the teacher's own booking, the child's consent and family still active, and
  // the assignment behind it still active once the child has been assigned
  const found = booking && (await findBookedChild(req, booking));
  if (
    !found ||
    (booking.assignmentId && String(found.assignment?._id) !== String(booking.assignmentId))
  ) {
    throw new AppError(404, "Booking not found");
  }

  return bookingRoom(req, res, booking);
}
