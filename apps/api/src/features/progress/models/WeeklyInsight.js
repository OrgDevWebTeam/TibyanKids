import mongoose from "mongoose";
import { assertChildInFamily } from "../../../shared/security/assertChildInFamily.js";

const lineSchema = new mongoose.Schema(
  {
    en: { type: String, required: true, maxlength: 300 },
    ar: { type: String, required: true, maxlength: 300 },
  },
  { _id: false },
);

const reinforcementSchema = lineSchema.clone();
reinforcementSchema.add({ detail: { type: lineSchema, default: null } });

const subjectPercentageSchema = new mongoose.Schema(
  {
    domain: {
      type: String,
      enum: ["character", "arabic", "future_skills", "faith"],
      required: true,
    },
    percentage: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    previousPercentage: {
      type: Number,
      min: 0,
      max: 100,
      default: null,
    },
    change: {
      type: Number,
      min: -100,
      max: 100,
      default: null,
    },
    trend: {
      type: String,
      enum: ["improved", "declined", "steady", null],
      default: null,
    },
  },
  { _id: false },
);

const weeklyInsightSchema = new mongoose.Schema(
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

    from: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      immutable: true,
    },

    to: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      immutable: true,
    },

    timeZone: {
      type: String,
      required: true,
      immutable: true,
    },

    subjectPercentages: {
      type: [subjectPercentageSchema],
      default: undefined,
    },

    evidenceStatus: {
      type: String,
      enum: ["sufficient", "limited"],
      required: true,
    },

    progress: {
      type: [lineSchema],
      default: [],
    },

    consistency: {
      type: [lineSchema],
      default: [],
    },
    dailyActivity: {
      type: [
        new mongoose.Schema(
          {
            date: {
              type: String,
              required: true,
              match: /^\d{4}-\d{2}-\d{2}$/,
            },
            active: {
              type: Boolean,
              required: true,
            },
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },

    reinforcement: {
      type: [reinforcementSchema],
      default: [],
    },

    recommendedActions: {
      type: [
        new mongoose.Schema(
          {
            en: {
              type: String,
              required: true,
              maxlength: 300,
            },
            ar: {
              type: String,
              required: true,
              maxlength: 300,
            },
            contentId: {
              type: mongoose.Schema.Types.ObjectId,
              ref: "Content",
              required: true,
            },
            reasonRule: {
              type: String,
              required: true,
            },
            rulesVersion: {
              type: String,
              required: true,
            },
          },
          { _id: false },
        ),
      ],
      default: [],
    },

    message: {
      type: lineSchema,
      default: null,
    },
  },
  { timestamps: true },
);

weeklyInsightSchema.index({ childId: 1, from: 1 }, { unique: true });

weeklyInsightSchema.pre("validate", async function () {
  await assertChildInFamily(this, {
    requireActive: true,
  });
});

weeklyInsightSchema.index({
  familyId: 1,
  childId: 1,
  from: -1,
});

const WeeklyInsight = mongoose.model("WeeklyInsight", weeklyInsightSchema);

export default WeeklyInsight;
