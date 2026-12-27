import mongoose from "mongoose";

// One Arabic item the content admin wrote (src/features/arabic/services/arabicContent.js), added to the app's own
// (packages/contracts/data/arabic_items.json), which cannot be changed:
// - letter: { letter, name: { ar, en } }, one the 28 do not have, such as ة;
// - word: { word, meaning: { ar, en }, question?: { choices, answer } }, its meaning question;
// - sentence: { sentence, gap, wordCode, en }, the gap filled by one of the words;
// - letterQuestion: { letterCode, prompt, choices, answer, audioUrl? }, asked after the letter.
// `content` is in the content file's format and checked with it (src/features/arabic/services/arabicItems.js). A word
// or a sentence reaches children once the content admin approved the pet's voice saying it, a letter
// once its name and its sound are recorded (features/arabic/models/LetterRecording.js).
const voiceSchema = new mongoose.Schema(
  {
    file: { type: String, match: /^[A-Z0-9-]{3,50}\.wav$/, required: true },
    text: { type: String, required: true },
    approvedAt: { type: Date, required: true },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { _id: false },
);

// A take of the voice, made for `takesText` (src/features/arabic/controllers/arabicVoiceController.js): its seed and
// whether the AI's reading check heard the text in it (null: the check could not tell)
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
