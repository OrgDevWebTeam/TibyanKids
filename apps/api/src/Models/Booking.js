import mongoose from "mongoose";
import { DAY_MINUTES } from "../teaching/weeklyTime.js";
import { MEETING_URL, meetingHistory } from "../teaching/meetingUrl.js";
import { SUBJECTS } from "./TeacherProfile.js";
import { assertChildInFamily } from "../utils/assertChildInFamily.js";

export const TOPIC_MAX_LENGTH = 100;

// A weekly lesson with a teacher (BE-08): the same weekday and time every week, until it is
// cancelled. A parent books it for their child with one of the child's assigned teachers.
// Times are minutes after midnight in `timeZone` (src/teaching/weeklyTime.js).
const bookingSchema = new mongoose.Schema(
  {
    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Family",
      required: true,
      immutable: true,
    },

    childId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Child",
      required: true,
      immutable: true,
    },

    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    // The assignment that allowed it. Ending the assignment cancels the booking.
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TeacherAssignment",
      required: true,
      immutable: true,
    },

    // 0 = Sunday ... 6 = Saturday
    weekday: { type: Number, min: 0, max: 6, required: true, immutable: true },

    start: { type: Number, min: 0, max: DAY_MINUTES, required: true, immutable: true },

    minutes: { type: Number, min: 1, required: true, immutable: true },

    timeZone: { type: String, required: true, immutable: true },

    // The Google Meet link the teacher saved for this lesson, the same every week
    meetingHistory,
    meetingUrl: { type: String, match: MEETING_URL, default: null },

    // Dates on which only that week's lesson was cancelled, and by whom
    skipped: [
      new mongoose.Schema(
        {
          date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
          by: { type: String, enum: ["parent", "teacher"], required: true },
          at: { type: Date, required: true },
        },
        { _id: false },
      ),
    ],

    // What the lesson teaches. null: the teacher has both subjects and none was chosen
    subject: { type: String, enum: [...SUBJECTS, null], default: null, immutable: true },

    // What the parent asked for when booking, or null when it is left to the teacher
    topic: {
      type: String,
      trim: true,
      maxlength: TOPIC_MAX_LENGTH,
      default: null,
      immutable: true,
    },

    // What the lesson of a date is about, written by the teacher. It comes before `topic`.
    topics: [
      new mongoose.Schema(
        {
          date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
          topic: { type: String, trim: true, maxlength: TOPIC_MAX_LENGTH, required: true },
        },
        { _id: false },
      ),
    ],

    status: { type: String, enum: ["active", "cancelled"], default: "active" },

    cancelledAt: { type: Date, default: null },

    // Who or what cancelled it
    cancelReason: { type: String, enum: ["parent", "teacher", "assignment_ended"], default: null },

    bookedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
  },
  { timestamps: true },
);

bookingSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// Slots start on a multiple of their length, so two active bookings of the same teacher (or the
// same child) at the same time always have the same start: these indexes refuse the second one,
// even when both are booked at the same moment.
bookingSchema.index(
  { teacherId: 1, weekday: 1, start: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
bookingSchema.index(
  { childId: 1, weekday: 1, start: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
bookingSchema.index({ assignmentId: 1, status: 1 });

const Booking = mongoose.model("Booking", bookingSchema);
export default Booking;
