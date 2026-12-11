import mongoose from "mongoose";

// A teacher's profile (FE-08): what a parent reads before booking. The teacher saves the whole
// profile at once (PUT /teacher/profile). The name stays on the user and the time zone on the
// teacher's hours (TeacherAvailability), so each is kept in one place only.
export const PROFILE_LIMITS = Object.freeze({
  city: 60,
  bio: 1000,
  subjectDescription: 300,
  // A title, place, qualification or institution
  itemText: 100,
  languages: 5,
  experiences: 20,
  qualifications: 20,
});
export const SUBJECTS = ["quran", "arabic"];

// A month as "YYYY-MM"
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

const maxItems = (max, label) => ({
  validator: (list) => list.length <= max,
  message: `At most ${max} ${label}`,
});

const subjectSchema = new mongoose.Schema(
  {
    subject: { type: String, enum: SUBJECTS, required: true },
    description: {
      type: String,
      trim: true,
      maxlength: PROFILE_LIMITS.subjectDescription,
      default: "",
    },
  },
  { _id: false },
);

const experienceSchema = new mongoose.Schema(
  {
    title: { type: String, trim: true, maxlength: PROFILE_LIMITS.itemText, required: true },
    place: { type: String, trim: true, maxlength: PROFILE_LIMITS.itemText, required: true },
    // `to` is empty while the teacher still works there
    from: { type: String, match: MONTH, required: true },
    to: { type: String, match: MONTH, default: null },
    current: { type: Boolean, default: false },
  },
  { _id: false },
);

const qualificationSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: PROFILE_LIMITS.itemText, required: true },
    institution: { type: String, trim: true, maxlength: PROFILE_LIMITS.itemText, required: true },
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
    city: { type: String, trim: true, maxlength: PROFILE_LIMITS.city, default: "" },
    // Two-letter ISO 3166-1 codes, for example JO
    country: { type: String, match: /^[A-Z]{2}$/, default: null },
    nationality: { type: String, match: /^[A-Z]{2}$/, default: null },
    // Two-letter ISO 639-1 codes, for example ar, en
    languages: {
      type: [{ type: String, match: /^[a-z]{2}$/ }],
      validate: maxItems(PROFILE_LIMITS.languages, "languages"),
    },
    subjects: {
      type: [subjectSchema],
      validate: {
        validator: (list) => new Set(list.map((item) => item.subject)).size === list.length,
        message: "Each subject only once",
      },
    },
    bio: { type: String, trim: true, maxlength: PROFILE_LIMITS.bio, default: "" },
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
