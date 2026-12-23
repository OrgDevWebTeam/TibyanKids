import mongoose from "mongoose";
import { DAY_MINUTES } from "../teaching/weeklyTime.js";
import { MEETING_URL, meetingHistory } from "../teaching/meetingUrl.js";
import { SUBJECTS } from "./TeacherProfile.js";
import { assertChildInFamily } from "../utils/assertChildInFamily.js";

export const TOPIC_MAX_LENGTH = 100;
export const ACCEPT_NOTE_MAX_LENGTH = 500;
export const PARENT_NOTE_MAX_LENGTH = 500;

// A weekly lesson with a teacher (BE-08): the same weekday and time every week, until it is
// cancelled. A parent books it for their child with one of the child's assigned teachers.
// Times are minutes after midnight in `timeZone`, the teacher's when it was booked: the lesson stays
// at that moment if the teacher moves (src/teaching/teacherZone.js).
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

    // The child's assignment to the teacher. A child is assigned once their first session with the
    // teacher is over (src/teaching/assignAfterLessons.js), so it is null until then. Ending the
    // assignment cancels the booking.
    assignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "TeacherAssignment",
      default: null,
    },

    // 0 = Sunday ... 6 = Saturday
    weekday: { type: Number, min: 0, max: 6, required: true, immutable: true },

    start: { type: Number, min: 0, max: DAY_MINUTES, required: true, immutable: true },

    minutes: { type: Number, min: 1, required: true, immutable: true },

    // The parent asked for a time outside the teacher's weekly hours (Pick another time), and the
    // teacher accepted it. The teacher's hours may change without it (setAvailability).
    outsideHours: { type: Boolean, default: false, immutable: true },

    // The date of the first lesson ("YYYY-MM-DD" in timeZone), the one the parent picked. No lesson
    // before it (isSkipped in src/teaching/lessonRoom.js). Null: from the booking on.
    startsOn: {
      type: String,
      match: /^\d{4}-\d{2}-\d{2}$/,
      default: null,
      immutable: true,
    },

    timeZone: { type: String, required: true, immutable: true },

    // The Google Meet link the teacher saved for this lesson, the same every week
    meetingHistory,
    meetingUrl: { type: String, match: MEETING_URL, default: null },

    // Dates on which only that week's lesson does not take place, and because of whom
    skipped: [
      new mongoose.Schema(
        {
          date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
          // "plan": the family's plan has no session left that month (src/teaching/planLessons.js)
          by: { type: String, enum: ["parent", "teacher", "plan"], required: true },
          at: { type: Date, required: true },
        },
        { _id: false },
      ),
    ],

    // The one-to-one sessions a month the family's plan gave when this was booked: a smaller plan
    // later does not take them away. null: no limit, also for lessons from before plans had one
    planSessions: { type: Number, min: 0, default: null, immutable: true },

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

    // What the parent wrote for the teacher when booking, about the child or the lesson. Only the
    // parent and this teacher read it: never the child, an email or a notification
    parentNote: {
      type: String,
      trim: true,
      maxlength: PARENT_NOTE_MAX_LENGTH,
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

    // A parent's booking is a request until the teacher accepts it. A pending request already
    // holds its time (status "active"), but has no lessons yet: no room, no reminders.
    approval: { type: String, enum: ["pending", "accepted"], default: "accepted" },

    // The session's title, set by the teacher when accepting. A title for one date comes first.
    title: { type: String, trim: true, maxlength: TOPIC_MAX_LENGTH, default: null },

    // What the teacher told the parent when accepting
    acceptNote: { type: String, trim: true, maxlength: ACCEPT_NOTE_MAX_LENGTH, default: null },

    acceptedAt: { type: Date, default: null },

    cancelledAt: { type: Date, default: null },

    // Who or what cancelled it
    cancelReason: {
      type: String,
      enum: ["parent", "teacher", "assignment_ended", "declined"],
      default: null,
    },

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
// even when both are booked at the same moment. The same hour in two time zones is two times, so
// the zone is in the key; createBooking compares across zones.
bookingSchema.index(
  { teacherId: 1, timeZone: 1, weekday: 1, start: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
bookingSchema.index(
  { childId: 1, timeZone: 1, weekday: 1, start: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
bookingSchema.index({ assignmentId: 1, status: 1 });

const Booking = mongoose.model("Booking", bookingSchema);
export default Booking;
