import mongoose from "mongoose";
import {
  CHILD_NAME_MAX_LENGTH,
  CHILD_NICKNAME_MAX_LENGTH,
  GENDERS,
  LANGUAGES,
} from "../constants/index.js";

const getAgeBand = (dob) => {
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;

  if (age >= 6 && age <= 8) return "6-8";
  if (age >= 9 && age <= 11) return "9-11";
  if (age >= 12 && age <= 14) return "12-14";
  return null;
};

const childSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: CHILD_NAME_MAX_LENGTH },

    // What the app calls the child, if the parent gives one. Optional.
    nickname: { type: String, trim: true, maxlength: CHILD_NICKNAME_MAX_LENGTH },

    dateOfBirth: { type: Date, required: true },

    familyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Family",
      required: true,
      immutable: true,
    },

    gender: { type: String, enum: GENDERS },

    country: { type: String, trim: true, maxlength: 60 },

    homeLanguage: { type: String, enum: LANGUAGES, default: "ar" },

    interests: [{ type: String, trim: true }],

    learningGoals: [{ type: String, trim: true }],

    arabicLevel: { type: Number, min: 0, max: 5 },

    quranLevel: { type: Number, min: 0, max: 5 },

    preferredSchedule: { type: String, trim: true },

    // The file name of the profile picture in the upload folder, not the picture itself.
    // select: false leaves it out of queries unless they ask for it.
    photoKey: { type: String, trim: true, maxlength: 100, select: false },

    status: {
      type: String,
      enum: ["pending_consent", "active", "archived"],
      default: "pending_consent",
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  },
);

childSchema.virtual("ageBand").get(function () {
  return this.dateOfBirth ? getAgeBand(this.dateOfBirth) : undefined;
});

childSchema.pre("validate", function () {
  if ((this.isNew || this.isModified("dateOfBirth")) && this.dateOfBirth) {
    if (!getAgeBand(this.dateOfBirth)) {
      this.invalidate("dateOfBirth", "Child age must be between 6 and 14");
    }
  }
});

childSchema.statics.findOwned = function (childId, familyId) {
  return this.findOne({ _id: childId, familyId });
};

childSchema.index({ familyId: 1, status: 1 });

const Child = mongoose.model("Child", childSchema);
export default Child;
