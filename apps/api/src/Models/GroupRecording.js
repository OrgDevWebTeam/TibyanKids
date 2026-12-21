import mongoose from "mongoose";

// The video of one group session, uploaded by its teacher after the session. The parents of the
// children who had a seat in it, and the platform admins, can watch it (src/controllers/groupRecordingController.js). Kept
// encrypted (src/utils/sessionVideoStorage.js) until `expiresAt`, then deleted. It shows several
// children, so it has no childId: deleting any one of them deletes the whole video.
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
  },
  { timestamps: true },
);

groupRecordingSchema.index({ expiresAt: 1 });

const GroupRecording = mongoose.model("GroupRecording", groupRecordingSchema);
export default GroupRecording;
