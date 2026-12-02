import mongoose from "mongoose";

export const NOTIFICATION_TYPES = ["daily_summary"];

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

    // For a daily summary: the summary it points to
    summaryId: { type: mongoose.Schema.Types.ObjectId, ref: "DailySummary", immutable: true },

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

const Notification = mongoose.model("Notification", notificationSchema);
export default Notification;
