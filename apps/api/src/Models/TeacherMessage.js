import mongoose from "mongoose";
import { assertChildInFamily } from "../utils/assertChildInFamily.js";

export const MESSAGE_MAX_LENGTH = 1000;

// A message between a teacher and the parent of a child assigned to them, about that child (FE-08).
// It is never changed, and deleted only with the child. The child's own login cannot read it.
const teacherMessageSchema = new mongoose.Schema(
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

    from: { type: String, enum: ["teacher", "parent"], required: true, immutable: true },

    // "" for a message that is only a voice
    text: { type: String, trim: true, default: "", maxlength: MESSAGE_MAX_LENGTH, immutable: true },

    // A voice message. The sound is an encrypted file in the recording store, with the same delete
    // date as a recitation (SEC-006). Once the file is gone storageKey is too, and the rest stays.
    voice: {
      type: new mongoose.Schema(
        {
          storageKey: { type: String, maxlength: 100, select: false },
          contentType: { type: String, required: true, maxlength: 100 },
          bytes: { type: Number, required: true, min: 1 },
          sha256: { type: String, required: true, match: /^[0-9a-f]{64}$/, select: false },
          expiresAt: { type: Date, required: true },
          removedAt: { type: Date, default: null },
        },
        { _id: false },
      ),
      default: undefined,
    },

    // When the other side saw it
    readAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

teacherMessageSchema.pre("validate", async function () {
  await assertChildInFamily(this, { requireActive: true });
  if (this.isNew && !this.text && !this.voice) this.invalidate("text", "The message is empty");
});

teacherMessageSchema.index({ childId: 1, teacherId: 1, _id: -1 });
// Finding the voices that must be deleted
teacherMessageSchema.index(
  { "voice.expiresAt": 1 },
  { partialFilterExpression: { "voice.storageKey": { $exists: true } } },
);

const TeacherMessage = mongoose.model("TeacherMessage", teacherMessageSchema);
export default TeacherMessage;
