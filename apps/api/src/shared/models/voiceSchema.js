import mongoose from "mongoose";

// The voice of a message, or of a teacher's review of a recording. The sound is an encrypted file in
// the recording store, with the same delete date as a recitation (SEC-006). Once the file is gone
// storageKey is too, and the rest stays.
export const voiceSchema = new mongoose.Schema(
  {
    storageKey: { type: String, maxlength: 100, select: false },
    contentType: { type: String, required: true, maxlength: 100 },
    bytes: { type: Number, required: true, min: 1 },
    sha256: { type: String, required: true, match: /^[0-9a-f]{64}$/, select: false },
    expiresAt: { type: Date, required: true },
    removedAt: { type: Date, default: null },
  },
  { _id: false },
);

/** The index that finds the voices that must be deleted. */
export const indexVoices = (schema) =>
  schema.index(
    { "voice.expiresAt": 1 },
    { partialFilterExpression: { "voice.storageKey": { $exists: true } } },
  );
