import mongoose from "mongoose";

// One ayah of the reciter's recitation, uploaded by the content admin (src/features/quran/services/referenceUploads.js)
// and checked: the file (in REFERENCE_AUDIO_DIR, named as the bundled ones: 001002.mp3), how long it
// is, and when each word of the ayah is said in it. Only a file that passed the check is kept. A
// surah joins the app's ayat once every one of its ayat has one (src/features/quran/services/referenceAyat.js).
const wordTimingSchema = new mongoose.Schema(
  {
    position: { type: Number, min: 1, required: true },
    startMs: { type: Number, min: 0, required: true },
    endMs: { type: Number, min: 0, required: true },
  },
  { _id: false },
);

const referenceRecitationSchema = new mongoose.Schema(
  {
    surah: { type: Number, min: 1, max: 114, required: true, immutable: true },
    ayah: { type: Number, min: 1, max: 286, required: true, immutable: true },
    audioFile: { type: String, match: /^\d{6}\.mp3$/, required: true },
    durationMs: { type: Number, min: 1, required: true },
    words: { type: [wordTimingSchema], required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

referenceRecitationSchema.index({ surah: 1, ayah: 1 }, { unique: true });

export default mongoose.model("ReferenceRecitation", referenceRecitationSchema);
