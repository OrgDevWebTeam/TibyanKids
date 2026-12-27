import mongoose from "mongoose";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";

export const SESSION_NOTE_MAX = 1000;

// What a teacher wrote to the parent about one child after a session, and the parent's one reply
// (FE-08, design "14 · Sessions"). One note per child and session.
const sessionNoteSchema = new mongoose.Schema(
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

    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    kind: { type: String, enum: ["weekly", "group"], required: true, immutable: true },

    // The booking of a weekly lesson, or the group session
    sessionId: { type: mongoose.Schema.Types.ObjectId, required: true, immutable: true },

    // The lesson's day in the teacher's time zone. null for a group session, which happens once.
    date: { type: String, match: /^\d{4}-\d{2}-\d{2}$/, default: null, immutable: true },

    text: { type: String, trim: true, required: true, maxlength: SESSION_NOTE_MAX },

    // Only the teacher sees it, and can still change it, until they submit it to the parent
    // (src/features/teaching/services/sessionDrafts.js). Not set on what was sent before there were drafts.
    draft: { type: Boolean },
    // When it was submitted. null for an older note, sent when it was created.
    sentAt: { type: Date, default: null },

    reply: {
      type: new mongoose.Schema(
        {
          text: { type: String, trim: true, required: true, maxlength: SESSION_NOTE_MAX },
          createdAt: { type: Date, required: true },
        },
        { _id: false },
      ),
      default: null,
    },

    // When the parent first saw the note. null: the note is new to them
    readAt: { type: Date, default: null },

    // When the teacher first opened the parent's reply. null: the reply is new, or there is none
    replyReadAt: { type: Date, default: null },
  },
  { timestamps: true },
);

sessionNoteSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
});

sessionNoteSchema.index({ childId: 1, sessionId: 1, date: 1 }, { unique: true });

const SessionNote = mongoose.model("SessionNote", sessionNoteSchema);
export default SessionNote;
