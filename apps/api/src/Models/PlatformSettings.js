import mongoose from "mongoose";

export const SETTINGS_ID = "platform";

// One document for the whole platform. `values` holds only what a platform admin has saved; the rest
// follows the defaults in src/config/platformSettings.js, which also checks every value.
export default mongoose.model(
  "PlatformSettings",
  new mongoose.Schema(
    {
      _id: { type: String, default: SETTINGS_ID },
      version: { type: Number, required: true },
      values: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    { timestamps: true, minimize: false },
  ),
);
