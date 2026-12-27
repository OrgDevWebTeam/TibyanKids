import mongoose from "mongoose";
import {
  ARABIC_SOURCES,
  NOTE_DECISIONS,
  NOTE_SOURCES,
  TEACHER_COMMENT_MAX,
  TEACHER_ERROR_CODES,
} from "../services/noteRules.js";
import { indexVoices, voiceSchema } from "../../../shared/models/voiceSchema.js";

// Something a teacher checks after a Quran session (BE-10, FR-QUR-006; the CRS "TeacherReview"):
// an ayah the model was not sure about, a session that ran out of time, or an accepted ayah from
// the review sample. Made by src/features/teaching/services/sessionNotes.js; a teacher decides and closes it.
// Never the child's audio or a transcript. The teacher's comment, as text or voice, is about a child, so it
// never goes to the audit log, a notification or the training export.
// An Arabic word or sentence the child could not read is checked the same way: `stage` and
// `itemCode` in place of the surah and the ayah (src/features/arabic/services/arabicReviews.js).

/** Whether the note is about Arabic. */
const isArabic = (note) => ARABIC_SOURCES.includes(note.source);
const ofQuran = {
  type: Number,
  required() {
    return !isArabic(this);
  },
  immutable: true,
};
const ofArabic = {
  type: String,
  required() {
    return isArabic(this);
  },
  immutable: true,
};

const teacherNoteSchema = new mongoose.Schema(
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

    // The Quran session; for an Arabic reading, the attempt itself
    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      immutable: true,
    },

    source: { type: String, enum: NOTE_SOURCES, required: true, immutable: true },

    surah: ofQuran,
    ayah: ofQuran,
    stage: { ...ofArabic, enum: ["words", "sentences"] },
    itemCode: { ...ofArabic, maxlength: 50 },

    // The QuranAttempt or ArabicAttempt to check (none for a session that ran out of time)
    attemptId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
      immutable: true,
    },

    // What the model decided for that attempt
    aiDecision: { type: String, default: null, immutable: true },

    status: { type: String, enum: ["open", "closed"], default: "open" },

    // A child without a teacher: who opened the note, and when. It is theirs for a while
    // (src/features/teaching/services/reviewTeacher.js)
    claimedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    claimedAt: { type: Date, default: null },

    decision: { type: String, enum: [...NOTE_DECISIONS, null], default: null },
    // The mistakes the teacher named with "needs_practice": word and code only
    errors: [
      new mongoose.Schema(
        {
          wordIndex: { type: Number, required: true, min: 1 },
          code: { type: String, enum: TEACHER_ERROR_CODES, required: true },
        },
        { _id: false },
      ),
    ],
    // What the teacher wrote for the parent, saved once with the decision. null when they wrote nothing.
    comment: { type: String, trim: true, maxlength: TEACHER_COMMENT_MAX, default: null },
    // What they said for the parent, saved with the decision too. A review can have both, one or neither.
    voice: { type: voiceSchema, default: undefined },
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// The job never makes the same note twice, even when two runs overlap
teacherNoteSchema.index({ sessionId: 1, source: 1, ayah: 1 }, { unique: true });
teacherNoteSchema.index({ childId: 1, status: 1, createdAt: -1 });
indexVoices(teacherNoteSchema);

const TeacherNote = mongoose.model("TeacherNote", teacherNoteSchema);
export default TeacherNote;
