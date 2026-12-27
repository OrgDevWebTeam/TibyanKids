import mongoose from "mongoose";
import { AGE_BANDS } from "../../../shared/constants.js";

// A teacher's profile (FE-08): what a parent reads before booking. The teacher saves the whole
// profile at once (PUT /teacher/profile). The name stays on the user and the time zone on the
// teacher's hours (TeacherAvailability), so each is kept in one place only.
export const PROFILE_LIMITS = Object.freeze({
  // A title, organisation, location, certificate or institution
  itemText: 100,
  // What the teacher taught in a job
  taught: 200,
  // The teacher's own words about themselves
  background: 500,
  // What they teach in one subject on Tibyan
  teaches: 200,
  experiences: 20,
  qualifications: 20,
  maxYearsOfExperience: 60,
  earliestYear: 1950,
});
export const SUBJECTS = ["quran", "arabic"];
// How families call the teacher; the app's words ("What she has taught") follow it
export const HONORIFICS = ["ustadh", "ustadha"];

// A month as "YYYY-MM"
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** Refuses a list that is too long. */
const maxItems = (max, label) => ({
  validator: (list) => list.length <= max,
  message: `At most ${max} ${label}`,
});
const eachOnce = {
  validator: (list) => new Set(list).size === list.length,
  message: "Each one only once",
};
/** A list of subjects. */
const subjectList = () => [{ type: String, enum: SUBJECTS }];
/** An optional text up to this length. */
const freeText = (maxlength) => ({ type: String, trim: true, maxlength, default: "" });
/** A country's two letters, or null. */
const country = () => ({ type: String, match: /^[A-Z]{2}$/, default: null });

const experienceSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: PROFILE_LIMITS.itemText, required: true },
    // The school or organisation
    organization: {
      type: String,
      trim: true,
      maxlength: PROFILE_LIMITS.itemText,
      required: true,
    },
    location: { type: String, trim: true, maxlength: PROFILE_LIMITS.itemText, default: "" },
    // `to` is empty while the teacher still works there
    from: { type: String, match: MONTH, required: true },
    to: { type: String, match: MONTH, default: null },
    current: { type: Boolean, default: false },
    taught: { type: String, trim: true, maxlength: PROFILE_LIMITS.taught, default: "" },
  },
  { _id: false },
);

const qualificationSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: PROFILE_LIMITS.itemText, required: true },
    institution: { type: String, trim: true, maxlength: PROFILE_LIMITS.itemText, required: true },
    year: {
      type: Number,
      min: PROFILE_LIMITS.earliestYear,
      required: true,
      validate: [
        { validator: Number.isInteger, message: "Year must be a whole number" },
        // Checked when saving, so "this year" is always right
        {
          validator: (year) => year <= new Date().getUTCFullYear(),
          message: "Year is in the future",
        },
      ],
    },
  },
  { _id: false },
);

const teacherProfileSchema = new mongoose.Schema(
  {
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },
    honorific: { type: String, enum: [...HONORIFICS, null], default: null },
    // A two-letter ISO 3166-1 code, for example JO
    nationality: country(),
    // Where the teacher lives
    city: freeText(PROFILE_LIMITS.itemText),
    country: country(),
    background: freeText(PROFILE_LIMITS.background),
    // The ages they teach
    ageBands: { type: [{ type: String, enum: AGE_BANDS }], validate: eachOnce },
    teaches: {
      quran: freeText(PROFILE_LIMITS.teaches),
      arabic: freeText(PROFILE_LIMITS.teaches),
    },
    yearsOfExperience: {
      type: Number,
      min: 0,
      max: PROFILE_LIMITS.maxYearsOfExperience,
      default: null,
      // Empty (null) until the teacher fills it in
      validate: {
        validator: (years) => years === null || Number.isInteger(years),
        message: "Years must be a whole number",
      },
    },
    subjects: { type: subjectList(), validate: eachOnce },
    // The file name of the picture in the photo store, not the picture itself. select: false leaves
    // it out of queries unless they ask for it; answers only say `hasPhoto`.
    photoKey: { type: String, trim: true, maxlength: 100, select: false },
    experiences: {
      type: [experienceSchema],
      validate: [
        maxItems(PROFILE_LIMITS.experiences, "experiences"),
        {
          // Still working there: no end month. Otherwise: an end month, not before the start.
          validator: (list) =>
            list.every((item) =>
              item.current ? item.to === null : item.to !== null && item.to >= item.from,
            ),
          message: "An experience ends after it starts, or is marked as current",
        },
      ],
    },
    qualifications: {
      type: [qualificationSchema],
      validate: maxItems(PROFILE_LIMITS.qualifications, "qualifications"),
    },
  },
  { timestamps: true },
);

// One profile per teacher
teacherProfileSchema.index({ teacherId: 1 }, { unique: true });

const TeacherProfile = mongoose.model("TeacherProfile", teacherProfileSchema);
export default TeacherProfile;
