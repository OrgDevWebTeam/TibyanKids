import mongoose from "mongoose";
import { SUBJECTS } from "../../teaching/models/TeacherProfile.js";

export const NOTIFICATION_TYPES = [
  "daily_summary",
  "quran_session_incomplete",
  "weekly_insight",
  "report_resolved",
  "lesson_cancelled",
  "lesson_starting",
  // For the teacher, when the lesson starts (src/features/teaching/services/lessonReminders.js)
  "lesson_started",
  // For the parent: the teacher accepted a lesson request (bookingRequestController.js)
  "lesson_accepted",
  // For the parent, about the family's plan (src/billing)
  "payment_failed",
  "renewal_soon",
  "subscription_ended",
  "plan_changed",
  "plan_cancelled",
  "payment_refunded",
  "plan_price_changing",
  // For the parent: the teacher wrote about a session (src/features/teaching/services/noteNotices.js)
  "session_note",
  // For the parent, once a day: the child's open home tasks (src/features/tasks/services/taskReminders.js)
  "task_reminder",
  // For the teacher (src/features/teaching/services/teacherNotices.js)
  "lesson_booked",
  "lesson_tomorrow",
  "recitation_to_review",
  "teacher_message",
  "parent_message",
  // For the author of a piece of content
  "content_rejected",
  "content_review_comment",
  "content_approval_undone",
  "content_approved",
  "content_published",
  "content_reported",
  // For the reviewer chosen for it
  "content_review_requested",
];
// A message in a user's inbox in the app (BE-11). Only its recipient can read it.
const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    familyId: { type: mongoose.Schema.Types.ObjectId, ref: "Family", immutable: true },

    childId: { type: mongoose.Schema.Types.ObjectId, ref: "Child", immutable: true },

    type: { type: String, enum: NOTIFICATION_TYPES, required: true, immutable: true },

    title: {
      en: { type: String, required: true, maxlength: 200 },
      ar: { type: String, required: true, maxlength: 200 },
    },

    // A line under the title, where the design gives one (the teacher's notices, "9 · Notifications")
    details: {
      en: { type: String, maxlength: 300 },
      ar: { type: String, maxlength: 300 },
    },

    // For a daily summary: the summary it points to
    summaryId: { type: mongoose.Schema.Types.ObjectId, ref: "DailySummary", immutable: true },

    // For a weekly insight: the report it points to
    weeklyInsightId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "WeeklyInsight",
      immutable: true,
    },

    // For a Quran session that ran out of time (BE-02): the session it points to
    sessionId: { type: mongoose.Schema.Types.ObjectId, ref: "QuranSession", immutable: true },

    // For a lesson: the weekly booking or the group session it is about
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", immutable: true },
    groupSessionId: { type: mongoose.Schema.Types.ObjectId, ref: "GroupSession", immutable: true },

    // For a message: the teacher of the conversation, which is about childId
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", immutable: true },

    // For the author or the reviewer of content: the content it is about
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: "Content", immutable: true },

    // For session_note: the note it points to, and what the session taught
    noteId: { type: mongoose.Schema.Types.ObjectId, ref: "SessionNote", immutable: true },
    subject: { type: String, enum: SUBJECTS, immutable: true },

    // What this notice is about, so each person is told once: the lesson and its day for
    // lesson_starting, lesson_started and lesson_tomorrow, the Quran session for recitation_to_review, the note for
    // session_note, the child and the day for task_reminder
    reminderKey: { type: String, maxlength: 80, immutable: true },

    // For lesson_starting and lesson_started: when the same was sent by email. null: not yet
    emailedAt: { type: Date, default: null },

    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ userId: 1, createdAt: -1 });
// One notification per summary
notificationSchema.index(
  { summaryId: 1 },
  { unique: true, partialFilterExpression: { summaryId: { $exists: true } } },
);

// One notification per session
notificationSchema.index(
  { sessionId: 1 },
  { unique: true, partialFilterExpression: { sessionId: { $exists: true } } },
);

// One notification per weekly insight
notificationSchema.index(
  { weeklyInsightId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      weeklyInsightId: { $exists: true },
    },
  },
);

// One reminder per person and lesson
notificationSchema.index(
  { userId: 1, reminderKey: 1 },
  { unique: true, partialFilterExpression: { reminderKey: { $exists: true } } },
);

notificationSchema.statics.countUnread = function (userId) {
  return this.countDocuments({ userId, readAt: null });
};

const Notification = mongoose.model("Notification", notificationSchema);
export default Notification;
