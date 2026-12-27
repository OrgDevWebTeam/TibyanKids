import mongoose from "mongoose";
import { LANGUAGES } from "../../../shared/constants.js";
import { isTimeZone } from "../../../shared/days.js";

const familySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },

    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    locale: { type: String, enum: LANGUAGES, default: "ar" },

    // Where the family lives, such as "Europe/London". null: never chosen (src/shared/familyZone.js)
    timeZone: {
      type: String,
      maxlength: 64,
      default: null,
      validate: {
        validator: (value) => value === null || isTimeZone(value),
        message: "Unknown time zone",
      },
    },

    // Always the same as the parent's own account
    status: { type: String, enum: ["active", "suspended", "deactivated"], default: "active" },
  },
  { timestamps: true },
);

familySchema.index({ parentId: 1 }, { unique: true });

const Family = mongoose.model("Family", familySchema);
export default Family;
