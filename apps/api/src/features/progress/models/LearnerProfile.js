import mongoose from "mongoose";

// Where one child stands (BE-03, BE-04). Built from the Quran attempts, so it can always be built again.
const ayahSchema = new mongoose.Schema(
  {
    surah: { type: Number, required: true },
    ayah: { type: Number, required: true },
    tries: { type: Number, min: 0, required: true },
    accepted: { type: Number, min: 0, required: true },
    errors: { type: Number, min: 0, required: true },
    uncertain: { type: Number, min: 0, required: true },
    lastDecision: { type: String, required: true },
    lastAt: { type: Date, required: true },
  },
  { _id: false },
);

const mistakeSchema = new mongoose.Schema(
  {
    surah: { type: Number, required: true },
    ayah: { type: Number, required: true },
    wordIndex: { type: Number, required: true },
    code: { type: String, required: true },
    count: { type: Number, min: 2, required: true },
    lastAt: { type: Date, required: true },
  },
  { _id: false },
);

const learnerProfileSchema = new mongoose.Schema(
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

    // 0 to 5, from the placement test or the parent. null: not known yet
    levels: {
      quran: { type: Number, min: 0, max: 5, default: null },
      arabic: { type: Number, min: 0, max: 5, default: null },
    },

    lastAyah: {
      type: new mongoose.Schema(
        {
          surah: { type: Number, required: true },
          ayah: { type: Number, required: true },
          decision: { type: String, required: true },
          at: { type: Date, required: true },
        },
        { _id: false },
      ),
      default: null,
    },

    ayat: [ayahSchema],

    // The same mistake (ayah, word and code) seen at least twice
    repeatedErrors: [mistakeSchema],

    // How many attempts it was built from, so a slower, older update never overwrites a newer one.
    attemptCount: { type: Number, min: 0, default: 0 },
  },
  { timestamps: true },
);

learnerProfileSchema.index({ childId: 1 }, { unique: true });

const LearnerProfile = mongoose.model("LearnerProfile", learnerProfileSchema);
export default LearnerProfile;
