import mongoose from "mongoose";
import { NOTE_DECISIONS, NOTE_SOURCES, TEACHER_ERROR_CODES } from "../notes/noteRules.js";

// Something a teacher checks after a Quran session (BE-10, FR-QUR-006; the CRS "TeacherReview"):
// an ayah the model was not sure about, a session that ran out of time, or an accepted ayah from
// the review sample. Made by src/notes/sessionNotes.js; a teacher decides and closes it.
// Codes and numbers only: no audio, transcript or free text.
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

    sessionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QuranSession",
      required: true,
      immutable: true,
    },

    source: { type: String, enum: NOTE_SOURCES, required: true, immutable: true },

    surah: { type: Number, required: true, immutable: true },
    ayah: { type: Number, required: true, immutable: true },

    // The attempt to check (none for a session that ran out of time)
    attemptId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "QuranAttempt",
      default: null,
      immutable: true,
    },

    // What the model decided for that attempt
    aiDecision: { type: String, default: null, immutable: true },

    status: { type: String, enum: ["open", "closed"], default: "open" },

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
    decidedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    decidedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// The job never makes the same note twice, even when two runs overlap
teacherNoteSchema.index({ sessionId: 1, source: 1, ayah: 1 }, { unique: true });
teacherNoteSchema.index({ childId: 1, status: 1, createdAt: -1 });
// The AI statistics read the notes opened and decided in a window of days, and the open ones (AI-06)
teacherNoteSchema.index({ createdAt: 1 });
teacherNoteSchema.index(
  { decidedAt: 1 },
  { partialFilterExpression: { decidedAt: { $type: "date" } } },
);
teacherNoteSchema.index({ status: 1 });

const TeacherNote = mongoose.model("TeacherNote", teacherNoteSchema);
export default TeacherNote;
