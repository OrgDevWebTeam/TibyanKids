// The video room of a weekly lesson (BE-09): POST /children/:id/bookings/:bookingId/room for the
// parent's account (the child joins through it) and POST /teacher/bookings/:bookingId/room for the
// teacher. Nobody else gets a token for the room.
import mongoose from "mongoose";
import AppError from "../utils/AppError.js";
import Booking from "../Models/Booking.js";
import ConsentRecord from "../Models/ConsentRecord.js";
import TeacherAssignment from "../Models/TeacherAssignment.js";
import User from "../Models/User.js";
import config from "../config/env.js";
import { recordAudit } from "../utils/audit.js";
import { findMyChild } from "../utils/findMyChild.js";
import { findAssignedChild } from "../teaching/assignedChild.js";
import { lessonWindow, roomToken } from "../teaching/lessonRoom.js";

const bookingId = (req) => {
  if (!mongoose.isValidObjectId(req.params.bookingId)) throw new AppError(404, "Booking not found");
  return String(req.params.bookingId);
};

/** Gives the token, or 409 with the opening time when the lesson is not now. Audited. */
async function giveRoom(req, res, booking, person) {
  if (!config.jitsi) throw new AppError(503, "Video lessons are not set up yet");

  const window = lessonWindow(booking);
  if (!window.open) {
    return res.status(409).json({
      status: "fail",
      error: "room_closed",
      message: "The room opens 10 minutes before the lesson",
      opensAt: window.opensAt,
    });
  }

  // Joining a lesson with a child is sensitive access: no token without its audit event
  await recordAudit({
    actor: req.user,
    action: "lesson.joined",
    target: { type: "Booking", id: booking._id },
  });
  res.status(200).json({ status: "success", room: roomToken({ booking, window, user: person }) });
}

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
  }).lean();
  // The lesson's teacher must still be assigned and active
  const live =
    booking &&
    (await TeacherAssignment.exists({ _id: booking.assignmentId, status: "active" })) &&
    (await User.exists({ _id: booking.teacherId, role: "teacher", status: "active" }));
  if (!live) throw new AppError(404, "Booking not found");

  return giveRoom(req, res, booking, {
    id: child._id,
    name: child.nickname || child.name,
    moderator: false,
  });
}

export async function teacherRoom(req, res) {
  const booking = await Booking.findOne({
    _id: { $eq: bookingId(req) },
    teacherId: req.user._id,
    status: "active",
  }).lean();
  // Security gate 2: the assignment behind this lesson is still active, and so are the child's
  // consent and family
  const found = booking && (await findAssignedChild(req, booking.childId));
  if (!found || String(found.assignment._id) !== String(booking.assignmentId)) {
    throw new AppError(404, "Booking not found");
  }

  const teacher = await User.findById(req.user._id).select("name").lean();
  return giveRoom(req, res, booking, {
    id: req.user._id,
    name: teacher?.name || "Teacher",
    moderator: true,
  });
}
