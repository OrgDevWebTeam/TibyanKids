import mongoose from "mongoose";

const weeklyValueSchema = new mongoose.Schema(
  {
    week: {
      type: String,
      required: true,
      unique: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },

    name: {
      ar: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100,
      },
      en: {
        type: String,
        required: true,
        trim: true,
        maxlength: 100,
      },
    },

    description: {
      ar: {
        type: String,
        trim: true,
        maxlength: 500,
      },
      en: {
        type: String,
        trim: true,
        maxlength: 500,
      },
    },

    taskIds: {
      type: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Content",
        },
      ],
      default: [],
    },

    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  { timestamps: true },
);

export default mongoose.model("WeeklyValue", weeklyValueSchema);
