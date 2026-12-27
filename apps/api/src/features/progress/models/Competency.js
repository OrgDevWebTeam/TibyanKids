import mongoose from "mongoose";
import { DOMAINS } from "../../../shared/constants.js";
import { LEVELS, levelName } from "../../content/services/contentLevels.js";

const competencySchema = new mongoose.Schema(
  {
    domain: {
      type: String,
      enum: DOMAINS,
      required: true,
    },

    code: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      immutable: true,
    },

    name: {
      ar: { type: String, required: true, trim: true },
      en: { type: String, required: true, trim: true },
    },

    ageBands: { type: [String], default: undefined },
    // The content levels it maps to, by name (src/features/content/services/contentLevels.js)
    levels: {
      type: [{ type: String, enum: LEVELS }],
      default: undefined,
      set: (levels) => (Array.isArray(levels) ? levels.map(levelName) : levels),
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

competencySchema.index({ code: 1 }, { unique: true });
competencySchema.index({ domain: 1, active: 1 });

const Competency = mongoose.model("Competency", competencySchema);
export default Competency;
