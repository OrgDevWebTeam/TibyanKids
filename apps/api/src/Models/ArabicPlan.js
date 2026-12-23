import mongoose from "mongoose";
import { LEVELS } from "../content/contentLevels.js";

// The Arabic plan of a level, set by the content admin: its days, each the codes of the stage's
// items the child learns that day, in order (src/arabic/arabicPlan.js). Finishing them opens the teacher's level-up
// (src/arabic/arabicLevelUp.js). A level without a plan learns every item of its stage.
const arabicPlanSchema = new mongoose.Schema(
  {
    level: {
      type: String,
      enum: LEVELS,
      required: true,
      unique: true,
      immutable: true,
    },
    days: { type: [[String]], required: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export default mongoose.model("ArabicPlan", arabicPlanSchema);
