import mongoose from "mongoose";

// What one child did on one day, for the parent (BE-11, FR-PAR-004). Facts only: counts of what
// happened, and the same counts as 3 short lines. No analysis, no judgement of the child
// (docs/ai/genai_and_safety_boundaries.md, 2.5).
const factsSchema = new mongoose.Schema(
  {
    ayatRecited: { type: Number, min: 0, required: true },
    recitationTries: { type: Number, min: 0, required: true },
    lessonsCompleted: { type: Number, min: 0, required: true },
    tasksCompleted: { type: Number, min: 0, required: true },
    observations: { type: Number, min: 0, required: true },
    reflections: { type: Number, min: 0, required: true },
  },
  { _id: false },
);

const lineSchema = new mongoose.Schema(
  {
    en: { type: String, required: true, maxlength: 200 },
    ar: { type: String, required: true, maxlength: 200 },
  },
  { _id: false },
);

const dailySummarySchema = new mongoose.Schema(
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

    // The day, as YYYY-MM-DD in timeZone
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },

    timeZone: { type: String, required: true, immutable: true },

    facts: { type: factsSchema, required: true, immutable: true },

    lines: {
      type: [lineSchema],
      required: true,
      immutable: true,
      validate: { validator: (lines) => lines.length === 3, message: "A summary has 3 lines" },
    },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

// One summary per child per day, even if the job runs twice
dailySummarySchema.index({ childId: 1, date: 1 }, { unique: true });
dailySummarySchema.index({ familyId: 1, childId: 1, date: -1 });

const DailySummary = mongoose.model("DailySummary", dailySummarySchema);
export default DailySummary;
