import mongoose from "mongoose";

// The video of a group session. It shows several children, so deleting any one of them deletes all of it.
const groupRecordingSchema = new mongoose.Schema(
  {
    // One video for one session
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GroupSession",
      required: true,
      unique: true,
    },
    teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // The name of the encrypted file. Never sent to anyone.
    storageKey: { type: String, required: true, select: false },
    contentType: { type: String, required: true },
    bytes: { type: Number, required: true, min: 1 },
    expiresAt: { type: Date, required: true },
    // Only the teacher sees it, until they submit it. Not set on what was sent before there were drafts.
    draft: { type: Boolean },
  },
  { timestamps: true },
);

groupRecordingSchema.index({ expiresAt: 1 });

const GroupRecording = mongoose.model("GroupRecording", groupRecordingSchema);
export default GroupRecording;
