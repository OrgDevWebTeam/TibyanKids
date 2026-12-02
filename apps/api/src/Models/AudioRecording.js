// Where the recording of one recitation attempt is kept, and when it must be deleted (SEC-006).
// The audio itself is encrypted in the audio storage, never in the database.
import mongoose from "mongoose";
import QuranAttempt from "./QuranAttempt.js";
import { assertChildInFamily } from "../utils/assertChildInFamily.js";

const audioRecordingSchema = new mongoose.Schema(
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

    // The recitation this is the sound of
    attemptId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QuranAttempt",
      required: true,
      immutable: true,
    },

    // The name of the encrypted file. select: false leaves it out of queries unless they ask for it.
    storageKey: { type: String, required: true, immutable: true, maxlength: 100, select: false },

    // What the player needs to know, such as audio/webm
    contentType: {
      type: String,
      required: true,
      immutable: true,
      maxlength: 100,
      match: /^audio\/[a-z0-9.+-]+$/,
    },

    expiresAt: { type: Date, required: true, immutable: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

audioRecordingSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// The attempt must be of the same child and family
audioRecordingSchema.pre("validate", async function () {
  if (!this.isNew || !this.attemptId) return;

  const { attemptId, childId, familyId } = this;
  if (!(await QuranAttempt.exists({ _id: attemptId, childId, familyId }))) {
    this.invalidate("attemptId", "The attempt does not belong to this child");
  }
});

// One recording per attempt
audioRecordingSchema.index({ attemptId: 1 }, { unique: true });
// Finding what must be deleted: everything of a child, or everything that has expired.
// Not a TTL index: MongoDB would delete this record and leave the file behind.
audioRecordingSchema.index({ childId: 1 });
audioRecordingSchema.index({ expiresAt: 1 });

const AudioRecording = mongoose.model("AudioRecording", audioRecordingSchema);
export default AudioRecording;
