import mongoose from "mongoose";
import { MAX_AYAT_PER_LESSON } from "../quran/quranLessons.js";
import { RECITATION_LEVELS } from "../quran/quranPlan.js";

// The Quran plan of a checker level, set by the content admin: one surah, or part of it, and how
// many of its ayat make a daily lesson. Every child at that level practises these ayat, a lesson a
// day, and finishing them opens the teacher's level-up
// (src/quran/levelUp.js). A level without a plan practises every ayah of the prototype.
const quranPlanSchema = new mongoose.Schema(
  {
    level: { type: String, enum: RECITATION_LEVELS, required: true, unique: true, immutable: true },
    surah: { type: Number, required: true },
    fromAyah: { type: Number, min: 1, required: true },
    toAyah: { type: Number, min: 1, required: true },
    // The ayat of one daily lesson (src/quran/quranLessons.js); older plans have the default
    ayatPerLesson: { type: Number, min: 1, max: MAX_AYAT_PER_LESSON },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export default mongoose.model("QuranPlan", quranPlanSchema);
