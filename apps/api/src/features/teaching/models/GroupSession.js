import mongoose from "mongoose";
import { AGE_BANDS } from "../../../shared/constants.js";
import { MEETING_URL, meetingHistory } from "../services/meetingUrl.js";
import { SUBJECTS } from "./TeacherProfile.js";

export const GROUP_LIMITS = Object.freeze({
  title: 100,
  description: 300,
  minSeats: 2,
  maxSeats: 100,
  minMinutes: 15,
  maxMinutes: 120,
  // How far ahead a session can be planned
  daysAhead: 90,
});

// A live session of one teacher with several children, once, on Google Meet (FE-08). A parent can
// enroll their child with any active teacher (GroupEnrollment): the seat opens the child to that
// teacher for the session only, as a booking does (security gate 2).
const groupSessionSchema = new mongoose.Schema(
  {
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    title: { type: String, trim: true, required: true, maxlength: GROUP_LIMITS.title },

    description: { type: String, trim: true, default: "", maxlength: GROUP_LIMITS.description },

    subject: { type: String, enum: SUBJECTS, required: true },

    // null = every age
    ageBand: { type: String, enum: [...AGE_BANDS, null], default: null },

    startsAt: { type: Date, required: true, immutable: true },

    minutes: {
      type: Number,
      min: GROUP_LIMITS.minMinutes,
      max: GROUP_LIMITS.maxMinutes,
      required: true,
      immutable: true,
    },

    // startsAt + minutes, kept so sessions can be found by when they end
    endsAt: { type: Date, required: true, immutable: true },

    seats: { type: Number, min: GROUP_LIMITS.minSeats, max: GROUP_LIMITS.maxSeats, required: true },

    meetingHistory,
    meetingUrl: { type: String, match: MEETING_URL, default: null },

    status: { type: String, enum: ["active", "cancelled"], default: "active" },

    cancelledAt: { type: Date, default: null },

    // When the teacher uploaded the video (GroupRecording). Kept after the video expires or is
    // deleted with a child, so the teacher is not asked for it again; null when they remove it.
    recordedAt: { type: Date, default: null },

    // Goes up with each enrolment, so two parents taking the last seat at the same moment cannot
    // both succeed (src/features/teaching/controllers/groupSessionController.js)
    changes: { type: Number, default: 0 },
  },
  { timestamps: true },
);

groupSessionSchema.index({ teacherId: 1, status: 1, startsAt: 1 });
groupSessionSchema.index({ status: 1, startsAt: 1 });

const GroupSession = mongoose.model("GroupSession", groupSessionSchema);
export default GroupSession;
