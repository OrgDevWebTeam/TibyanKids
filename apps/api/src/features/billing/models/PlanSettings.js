import mongoose from "mongoose";

export const PLAN_SETTINGS_ID = "plans";

// One document: what the plans cost and give, once a platform admin has changed them. Until then
// there is none, and the plans are the ones in src/features/billing/services/plans.js.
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
