import mongoose from "mongoose";

// The video of one lesson of a weekly booking, uploaded by its teacher after the lesson. Only the
// child's parent and the platform admins can watch it (src/features/teaching/controllers/sessionRecordingController.js). The file is kept
// encrypted (src/shared/storage/sessionVideoStorage.js) until `expiresAt`, then deleted.
const sessionRecordingSchema = new mongoose.Schema(
  {
    bookingId: { type: mongoose.Schema.Types.ObjectId, ref: "Booking", required: true },
    // The lesson's day, in the teacher's time zone, as the lesson routes take it
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, required: true },
    familyId: { type: mongoose.Schema.Types.ObjectId, ref: "Family", required: true },
    childId: { type: mongoose.Schema.Types.ObjectId, ref: "Child", required: true },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // The name of the encrypted file. Never sent to anyone.
    storageKey: { type: String, required: true, select: false },
    contentType: { type: String, required: true },
    bytes: { type: Number, required: true, min: 1 },
    expiresAt: { type: Date, required: true },
    // Only the teacher sees it, and can still change it, until they submit it to the parent
    // (src/features/teaching/services/sessionDrafts.js). Not set on what was sent before there were drafts.
    draft: { type: Boolean },
  },
  { timestamps: true },
);

// One video for one lesson
sessionRecordingSchema.index({ bookingId: 1, date: 1 }, { unique: true });
sessionRecordingSchema.index({ expiresAt: 1 });

const SessionRecording = mongoose.model("SessionRecording", sessionRecordingSchema);
export default SessionRecording;
