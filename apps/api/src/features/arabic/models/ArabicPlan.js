import mongoose from "mongoose";
import { LEVELS } from "../../content/services/contentLevels.js";

// The order of a level's Arabic items. The codes are still kept in days, but only their order counts now.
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
