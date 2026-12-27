import mongoose from "mongoose";
import { AI_DECISIONS } from "@tibyan/contracts";
import { SESSION_STATES } from "../services/sessionRules.js";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";

// One sitting of a child reciting a surah (BE-02). The rules are in src/features/quran/services/sessionRules.js.
// Only ids, numbers, decisions and reasons: the audio and the findings stay with the attempts.
const trySchema = new mongoose.Schema(
  {
    attemptId: { type: mongoose.Schema.Types.ObjectId, ref: "QuranAttempt", required: true },
    ayah: { type: Number, required: true },
    decision: { type: String, enum: AI_DECISIONS, required: true },
    // The AI gave no answer (down, slow or off): its "uncertain" moved the child on (sessionRules.js)
    aiFailed: { type: Boolean, default: false },
    // Accepted, but the AI marked a finding for the teacher (policy v2: a sure quran-muaalem
    // pronunciation finding at intermediate or advanced). The ayah goes to the teacher
    teacherCheck: { type: Boolean, default: false },
    at: { type: Date, required: true },
  },
  { _id: false },
);

// A recording whose audio could not be checked (record again). Nothing else of it is saved.
const unclearTrySchema = new mongoose.Schema(
  {
    ayah: { type: Number, required: true },
    // The quality gate's or the AI service's reason, e.g. too_quiet or DECODE_FAILED
    reason: { type: String, required: true, maxlength: 40 },
    // The app's id of the recording, so the same upload sent again counts once
    clientAttemptId: { type: String, required: true, maxlength: 64 },
    at: { type: Date, required: true },
  },
  { _id: false },
);

const quranSessionSchema = new mongoose.Schema(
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

    surah: { type: Number, required: true, immutable: true },

    status: { type: String, enum: SESSION_STATES, default: "active" },

    // The ayah the child is on. Never goes back.
    currentAyah: { type: Number, min: 1, required: true },

    // The lesson it recites (features/quran/models/QuranLesson.js): its ayat are firstAyah to lastAyah, and the
    // session ends after lastAyah. Null for a session from before lessons: the whole surah.
    lessonId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QuranLesson",
      default: null,
      immutable: true,
    },
    firstAyah: { type: Number, min: 1, default: null, immutable: true },
    lastAyah: { type: Number, min: 1, default: null, immutable: true },

    startedAt: { type: Date, required: true, immutable: true },

    // When it ends unless the child is heard from again (FR-QUR-007): it moves on while the Quran
    // planet is open, and stops when the plan's time is used up (quranSessions.js, keepSession)
    deadlineAt: { type: Date, required: true },

    endedAt: { type: Date, default: null },

    // The incomplete session this one continues, if any
    resumedFrom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QuranSession",
      default: null,
      immutable: true,
    },

    // Every attempt counted in this session, in order
    tries: [trySchema],

    // Every unclear recording counted in this session, in order. With the wrong tries, they count
    // toward the retry limit (sessionRules.js).
    unclearTries: [unclearTrySchema],

    // When the notes job made this session's teacher notes (BE-10). null: not yet
    notesMadeAt: { type: Date, default: null },
  },
  { timestamps: true },
);

quranSessionSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

// One active session per child, even when the app asks to start twice at the same moment
quranSessionSchema.index(
  { childId: 1 },
  { unique: true, partialFilterExpression: { status: "active" } },
);
quranSessionSchema.index({ childId: 1, surah: 1, createdAt: -1 });
// For the job that ends the sessions whose time is over
quranSessionSchema.index({ status: 1, deadlineAt: 1 });
// For the job that makes the teacher notes of ended sessions
quranSessionSchema.index({ notesMadeAt: 1, status: 1 });

const QuranSession = mongoose.model("QuranSession", quranSessionSchema);
export default QuranSession;
