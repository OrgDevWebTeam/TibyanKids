import mongoose from "mongoose";
import { RECITATION_LEVELS } from "../services/quranPlan.js";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";

// A child's Quran lesson of the day (src/features/quran/services/quranLessons.js): a few ayat of one surah, recited
// in sessions that carry its id. "open": today's, or one not finished yet. "done": its last ayah
// was reached. "waiting": the teacher asked for a lesson again, which they no longer can; one
// already asked for opens the next time the child comes.
const quranLessonSchema = new mongoose.Schema(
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
    // The checker level the lesson is for: a level-up starts the new level's plan
    level: { type: String, enum: RECITATION_LEVELS, required: true, immutable: true },
    surah: { type: Number, required: true, immutable: true },
    fromAyah: { type: Number, min: 1, required: true, immutable: true },
    toAyah: { type: Number, min: 1, required: true, immutable: true },
    status: { type: String, enum: ["waiting", "open", "done"], required: true },
    // The day it opened, in the family's time zone (YYYY-MM-DD); null while it waits
    day: { type: String, default: null },
    doneAt: { type: Date, default: null },
    // A lesson again: the one repeated, and the teacher who asked
    repeatOf: { type: mongoose.Schema.Types.ObjectId, ref: "QuranLesson", default: null },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);

quranLessonSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// One open lesson, and one waiting, per child and level at a time
quranLessonSchema.index(
  { childId: 1, level: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: { $in: ["open", "waiting"] } } },
);
quranLessonSchema.index({ childId: 1, createdAt: -1 });

export default mongoose.model("QuranLesson", quranLessonSchema);
