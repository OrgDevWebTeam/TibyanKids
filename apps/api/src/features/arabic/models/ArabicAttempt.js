// One step of a child in the Arabic track (BE-07): a letter seen and heard, a word read aloud, a
// meaning chosen, or a letter picked by its sound (a question). The recording is kept apart
// (AudioRecording), and only when a teacher reviews the reading.
import mongoose from "mongoose";
import { AI_DECISIONS, AI_QUALITIES } from "@tibyan/contracts";
import { ATTEMPT_STAGES } from "../services/arabicItems.js";
import { AI_FAILURES } from "../../quran/models/QuranAttempt.js";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";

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

    stage: { type: String, enum: ATTEMPT_STAGES, required: true, immutable: true },

    // The item of packages/contracts/data/arabic_items.json
    itemCode: { type: String, required: true, immutable: true, maxlength: 50 },

    // Made by the app for each step. The same id again is the same attempt (VAL-010)
    clientAttemptId: { type: String, required: true, immutable: true, trim: true, maxlength: 64 },

    // Letters: always true (seen and heard). Meanings and questions: the choice was right.
    // Words: the AI accepted the reading.
    correct: { type: Boolean, required: true, immutable: true },

    // Meanings and questions only: the choice made (a choice's id, or a letter's or a word's code
    // for a question the app makes)
    choice: { type: String, maxlength: 20, immutable: true },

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

    // Words and sentences only: the AI could not hear the reading. It has no result, and it counts
    // as one of the item's tries, as an unclear recitation does on the Quran planet.
    unclear: { type: Boolean, default: false, immutable: true },

    // Words only: set when the AI service failed and the fallback result was saved
    aiFailure: { type: String, enum: AI_FAILURES, default: null, immutable: true },

    // Readings a teacher reviewed only: it wins over the AI's. "poor_audio": the try does not count
    teacherDecision: {
      type: String,
      enum: ["accepted", "error", "poor_audio", null],
      default: null,
    },
    teacherDecidedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

arabicAttemptSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// One attempt per step, even if the app sends it twice (VAL-010)
arabicAttemptSchema.index({ childId: 1, clientAttemptId: 1 }, { unique: true });
arabicAttemptSchema.index({ childId: 1, stage: 1, itemCode: 1, createdAt: 1 });

const ArabicAttempt = mongoose.model("ArabicAttempt", arabicAttemptSchema);
export default ArabicAttempt;
