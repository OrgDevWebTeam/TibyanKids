// What one lesson is about, such as "Surah Al-Ikhlas, ayat 1 to 3" (FE-08, docs/contracts/lessons.md).
// The teacher writes it for each date, and the child's family reads it. Without one, the lesson has
// the topic the parent wrote when booking (bookingController.js).
import mongoose from "mongoose";
import AppError from "../../../shared/AppError.js";
import Booking from "../models/Booking.js";
import { addDays, dayOf } from "../../../shared/days.js";
import { findBookedChild } from "../services/assignedChild.js";
import { lessonOn } from "../services/lessonDate.js";
import { topicOf } from "../services/lessonRoom.js";
import { teacherZone } from "../services/teacherZone.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { showToTeacher } from "../services/showBooking.js";

// A topic can also be written after the lesson, as far back as the past lessons list goes by default
const MAX_DAYS_BACK = 28;

/** PUT /teacher/bookings/:bookingId/lessons/:date/topic: saves the topic, or null to remove it. */
export async function saveLessonTopic(req, res) {
  if (!mongoose.isValidObjectId(req.params.bookingId)) throw new AppError(404, "Booking not found");
  const mine = {
    _id: { $eq: String(req.params.bookingId) },
    teacherId: req.user._id,
    status: "active",
  };
  const found = await Booking.findOne(mine).lean();
  // Security gate 2, as for the room
  if (!found || !(await findBookedChild(req, found))) {
    throw new AppError(404, "Booking not found");
  }

  const now = new Date();
  const { date, startsAt } = lessonOn(req.params.date, found, now);
  if (startsAt < found.createdAt || date < addDays(dayOf(now, found.timeZone), -MAX_DAYS_BACK)) {
    throw new AppError(400, "There is no lesson to change on this day");
  }

  const topic = req.body.topic === null ? null : String(req.body.topic);
  // One topic for each date: the old one goes and the new one comes, together
  const booking = await inTransaction(async (session) => {
    const cleared = await Booking.findOneAndUpdate(
      mine,
      { $pull: { topics: { date } } },
      { returnDocument: "after", session },
    );
    if (!cleared || topic === null) return cleared;
    return Booking.findOneAndUpdate(
      mine,
      { $push: { topics: { date, topic } } },
      { returnDocument: "after", runValidators: true, session },
    );
  });
  if (!booking) throw new AppError(404, "Booking not found");
  res.status(200).json({
    status: "success",
    lesson: { date, topic: topicOf(booking, date) },
    booking: showToTeacher(booking, await teacherZone(req.user._id)),
  });
}
