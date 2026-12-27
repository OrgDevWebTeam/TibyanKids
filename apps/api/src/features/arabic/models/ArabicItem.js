import mongoose from "mongoose";

// One Arabic item the content admin wrote: a letter, word, sentence or letterQuestion, checked as the file's are.
const voiceSchema = new mongoose.Schema(
  {
    file: { type: String, match: /^[A-Z0-9-]{3,50}\.wav$/, required: true },
    text: { type: String, required: true },
    approvedAt: { type: Date, required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: false },
);

// A take of the voice: its seed, and whether the AI heard the text in it (null: it could not tell)
const takeSchema = new mongoose.Schema(
  {
    seed: { type: Number, min: 1, max: 40, required: true },
    heardRight: { type: Boolean, default: null },
  },
  { _id: false },
);

const arabicItemSchema = new mongoose.Schema(
  {
    code: { type: String, match: /^[LWSQ]-[A-Z0-9-]{1,40}$/, required: true, immutable: true },
    kind: {
      type: String,
      enum: ["letter", "word", "sentence", "letterQuestion"],
      required: true,
      immutable: true,
    },
    content: { type: Object, required: true },
    // A letter: when each of its recordings was uploaded
    recordings: {
      name: { type: Date, default: null },
      sound: { type: Date, default: null },
    },
    voice: { type: voiceSchema, default: null },
    takes: { type: [takeSchema], default: [] },
    takesText: { type: String, default: null },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true, minimize: false },
);

arabicItemSchema.index({ code: 1 }, { unique: true });

export default mongoose.model("ArabicItem", arabicItemSchema);
