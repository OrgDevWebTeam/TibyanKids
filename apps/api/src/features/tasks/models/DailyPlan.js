import mongoose from "mongoose";
import { RULES } from "../services/planDay.js";

// One child's plan for one day (BE-04), made once by src/features/tasks/services/dailyPlans.js and then kept as it
// was, so the day does not change under the child while they work through it. Ids and numbers
// only: the lesson titles are read from the content when the plan is shown.
const planItemSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ["ayah", "content", "arabic"], required: true },
    // The rule that chose this item (src/features/tasks/services/planDay.js)
    reasonRule: { type: String, enum: Object.values(RULES), required: true },
    surah: { type: Number },
    ayah: { type: Number },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: "Content" },
    // The Arabic planet's level for an "arabic" item (src/features/arabic/services/arabicDay.js)
    level: { type: String, enum: ["letters", "words", "sentences"] },
  },
  { _id: false },
);

const dailyPlanSchema = new mongoose.Schema(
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

    // YYYY-MM-DD in the family's time zone
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/, immutable: true },

    timeZone: { type: String, required: true, immutable: true },

    rulesVersion: { type: Number, required: true, immutable: true },

    items: [planItemSchema],
  },
  { timestamps: true },
);

// One plan per child and day, even when the job and the Today page make it at the same moment
dailyPlanSchema.index({ childId: 1, date: 1 }, { unique: true });

const DailyPlan = mongoose.model("DailyPlan", dailyPlanSchema);
export default DailyPlan;
