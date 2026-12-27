import mongoose from "mongoose";

export const SETTINGS_ID = "platform";

// One document for the whole platform: only what an admin saved. The defaults are in platformSettings.js.
export default mongoose.model(
  "PlatformSettings",
  new mongoose.Schema(
    {
      _id: { type: String, default: SETTINGS_ID },
      version: { type: Number, required: true },
      // The email provider's account, once an admin entered one. The key only as secretBox.js locks it
      mail: { type: { _id: false, from: String, key: String }, default: undefined },
      values: { type: mongoose.Schema.Types.Mixed, default: {} },
    },
    { timestamps: true, minimize: false },
  ),
);
