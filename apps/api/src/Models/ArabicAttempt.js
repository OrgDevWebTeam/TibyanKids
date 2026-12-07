// One step of a child in the Arabic track (BE-07): a letter seen and heard, a word read aloud, or
// a meaning chosen. The recording of a word is never stored: only the AI's decision is kept.
import mongoose from "mongoose";
import { AI_DECISIONS, AI_QUALITIES } from "@tibyan/contracts";
import { ARABIC_STAGES } from "../arabic/arabicItems.js";
import { AI_FAILURES } from "./QuranAttempt.js";
import { assertChildInFamily } from "../utils/assertChildInFamily.js";

const arabicAttemptSchema = new mongoose.Schema(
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

    stage: { type: String, enum: ARABIC_STAGES, required: true, immutable: true },

    // The item of packages/contracts/data/arabic_items.json
    itemCode: { type: String, required: true, immutable: true, maxlength: 50 },

    // Made by the app for each step. The same id again is the same attempt (VAL-010)
    clientAttemptId: { type: String, required: true, immutable: true, trim: true, maxlength: 64 },

    // Letters: always true (seen and heard). Meanings: the choice was right.
    // Words: the AI accepted the reading.
    correct: { type: Boolean, required: true, immutable: true },

    // Meanings only: the choice made
    choice: { type: String, maxlength: 1, immutable: true },

    // Words only: the AI's result, without findings (a word check has none)
    result: {
      type: new mongoose.Schema(
        {
          model: { type: String, required: true },
          modelVersion: { type: String, required: true },
          decision: { type: String, enum: AI_DECISIONS, required: true },
          quality: { type: String, enum: AI_QUALITIES, required: true },
          processingMs: { type: Number, min: 0, required: true },
        },
        { _id: false },
      ),
      default: null,
      immutable: true,
    },

    // Words only: set when the AI service failed and the fallback result was saved
    aiFailure: { type: String, enum: AI_FAILURES, default: null, immutable: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

arabicAttemptSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// One attempt per step, even if the app sends it twice (VAL-010)
arabicAttemptSchema.index({ childId: 1, clientAttemptId: 1 }, { unique: true });
arabicAttemptSchema.index({ childId: 1, stage: 1, itemCode: 1, createdAt: 1 });
// The AI statistics read the words of a window of days (AI-06)
arabicAttemptSchema.index({ stage: 1, createdAt: 1 });

const ArabicAttempt = mongoose.model("ArabicAttempt", arabicAttemptSchema);
export default ArabicAttempt;
