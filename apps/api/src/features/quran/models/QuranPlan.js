import mongoose from "mongoose";
import { RECITATION_LEVELS } from "../services/quranPlan.js";

// The Quran plan of a checker level, set by the content admin: a list of days, each a range of ayat
// of one surah (src/features/quran/services/quranPlan.js). Every child at that level learns a day a day, and
// finishing the last day opens the teacher's level-up (src/features/quran/services/levelUp.js). A level without a
// plan practises every ayah of the prototype.
const planDaySchema = new mongoose.Schema(
  {
    surah: { type: Number, min: 1, max: 114, required: true },
    fromAyah: { type: Number, min: 1, required: true },
    toAyah: { type: Number, min: 1, required: true },
  },
  { _id: false },
);

const quranPlanSchema = new mongoose.Schema(
  {
    level: { type: String, enum: RECITATION_LEVELS, required: true, unique: true, immutable: true },
    days: { type: [planDaySchema], required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export default mongoose.model("QuranPlan", quranPlanSchema);
