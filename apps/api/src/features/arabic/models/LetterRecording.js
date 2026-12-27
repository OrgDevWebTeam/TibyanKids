import mongoose from "mongoose";

// A recording of a letter the content admin added (features/arabic/models/ArabicItem.js): its name ("hamza") or its
// sound ("a"). A second or two each, so they are kept here and need no folder on the server. The
// app's own letters are files (LETTER_AUDIO_DIR).
export const LETTER_RECORDINGS = ["name", "sound"];

const letterRecordingSchema = new mongoose.Schema(
  {
    code: { type: String, match: /^L-[A-Z0-9-]{1,40}$/, required: true, immutable: true },
    kind: { type: String, enum: LETTER_RECORDINGS, required: true, immutable: true },
    contentType: { type: String, required: true },
    audio: { type: Buffer, required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

letterRecordingSchema.index({ code: 1, kind: 1 }, { unique: true });

export default mongoose.model("LetterRecording", letterRecordingSchema);
