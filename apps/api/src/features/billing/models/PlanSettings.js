import mongoose from "mongoose";

export const PLAN_SETTINGS_ID = "plans";

// What the plans cost and give, once changed. Until then they are the ones in plans.js.
export default mongoose.model(
  "PlanSettings",
  new mongoose.Schema(
    {
      _id: { type: String, default: PLAN_SETTINGS_ID },
      version: { type: Number, required: true },
      values: { type: mongoose.Schema.Types.Mixed, required: true },
    },
    { timestamps: true, minimize: false },
  ),
);
