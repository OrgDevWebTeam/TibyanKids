import mongoose from "mongoose";
import { LEVELS } from "../../content/services/contentLevels.js";
import {
  CHILD_NAME_MAX_LENGTH,
  CHILD_PETS,
  CHILD_AVATAR_IDS,
  CHILD_NICKNAME_MAX_LENGTH,
  GENDERS,
  LANGUAGES,
  MAX_CHILD_AGE,
  MIN_CHILD_AGE,
} from "../../../shared/constants.js";

/** The child's age group, or null outside the app's ages. */
const getAgeBand = (dob) => {
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age -= 1;

  if (age >= MIN_CHILD_AGE && age <= 8) return "6-8";
  if (age >= 9 && age <= 11) return "9-11";
  // 12 and over: the band keeps its stored name (src/shared/constants.js)
  if (age >= 12 && age <= MAX_CHILD_AGE) return "12-14";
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

    faithLessonId: { type: mongoose.Schema.Types.ObjectId, ref: "Content", select: false },
    characterLessonId: { type: mongoose.Schema.Types.ObjectId, ref: "Content", select: false },
    mealRevision: { type: Number, select: false },
    pet: { type: String, enum: CHILD_PETS, default: null },
    avatarId: {
      type: String,
      enum: CHILD_AVATAR_IDS,
      default: null,
    },

    country: { type: String, trim: true, maxlength: 60 },

    homeLanguage: { type: String, enum: LANGUAGES, default: "ar" },

    interests: [{ type: String, trim: true }],

    learningGoals: [{ type: String, trim: true }],

    // The child's level on every planet: beginner, intermediate or advanced. The placement tests
    // set the first one; it moves up once the level's tasks are done and a teacher has confirmed
    // the Quran and Arabic level-ups (src/features/progress/services/childLevel.js). Null: worked out from the tests.
    level: { type: String, enum: [...LEVELS, null], default: null },
    // When the child last moved up a level; null while still at the first one.
    levelReachedAt: { type: Date, default: null },

    arabicLevel: { type: Number, min: 0, max: 5 },
    // When, and by which teacher, the most recent Arabic level-up was confirmed.
    arabicLevelConfirmedAt: { type: Date, default: null },
    arabicLevelConfirmedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    quranLevel: { type: Number, min: 0, max: 5 },
    // Successful sessions before this date cannot be reused for promotion.
    quranLevelConfirmedAt: {
      type: Date,
      default: null,
    },

    // Teacher who confirmed the most recent Quran level-up.
    quranLevelConfirmedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // The teacher the parent chose to review the child's recitations, and their Arabic reading. null,
    // or no longer the child's teacher: the first one they had (src/features/teaching/services/reviewTeacher.js)
    reviewTeachers: {
      quran: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      arabic: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    },

    // The surahs a teacher of the Quran says the child knows by heart (memorizedSurahController.js)
    memorizedSurahs: [
      {
        _id: false,
        surah: { type: Number, required: true, min: 1, max: 114 },
        markedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
        markedAt: { type: Date, required: true },
      },
    ],

    preferredSchedule: { type: String, trim: true },

    // The file name of the profile picture in the photo store, not the picture itself.
    // select: false leaves it out of queries unless they ask for it.
    photoKey: { type: String, trim: true, maxlength: 100, select: false },

    // The pet's welcome with the child's name ("Welcome, Layla!"), one clip per language, made by
    // the voice service (src/shared/storage/childNameClips.js). key: the encrypted file in the photo store.
    nameClips: {
      type: [
        {
          _id: false,
          language: { type: String, enum: ["ar", "en"], required: true },
          key: { type: String, maxlength: 100, required: true },
        },
      ],
      default: undefined,
      select: false,
    },

    // The child's PIN for opening their profile on a shared device (FR-AUTH-002). A bcrypt
    // hash checks it, and it never leaves the API. pinSetAt is not secret: it gives hasPin.
    pinHash: { type: String, select: false },

    // The same PIN encrypted, so the family's parent can read it (GET /children/:id/pin). None for a
    // PIN from before 2026-12-26 until it is typed or changed.
    pinSealed: { type: String, select: false },

    pinSetAt: { type: Date, default: null },

    // Wrong PINs in a row. At 5 the profile locks until pinLockedUntil (src/shared/security/childPin.js).
    pinFailedAttempts: { type: Number, min: 0, select: false },

    pinLockedUntil: { type: Date, select: false },

    // The QR that signs the child in on their own device (src/shared/security/childLogin.js): the hash of its
    // code, and until when it works
    loginCodeHash: { type: String, select: false },
    // The code encrypted, so the parent's screens show the same QR until it is used or its hour ends
    loginCodeSealed: { type: String, select: false },
    loginCodeExpiresAt: { type: Date, select: false },

    // Goes up when the parent signs the child out, so the child's older logins are refused
    loginVersion: { type: Number, min: 0, default: 0, select: false },

    status: {
      type: String,
      enum: ["pending_consent", "active", "archived"],
      default: "pending_consent",
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      // The PIN fields never reach a response, even when a query loaded them. hasPin says enough.
      transform: (_doc, ret) => {
        delete ret.photoKey;
        // The parent reads these in Quran progress
        delete ret.memorizedSurahs;
        delete ret.nameClips;
        delete ret.pinHash;
        delete ret.pinSealed;
        delete ret.pinSetAt;
        delete ret.pinFailedAttempts;
        delete ret.pinLockedUntil;
        delete ret.loginCodeHash;
        delete ret.loginCodeSealed;
        delete ret.loginCodeExpiresAt;
        delete ret.loginVersion;
        return ret;
      },
    },
    toObject: { virtuals: true },
  },
);

// What the profile picker needs to know: whether a PIN must be typed
childSchema.virtual("hasPin").get(function () {
  return Boolean(this.pinSetAt);
});

// Whether the child has an uploaded profile picture.
childSchema.virtual("hasPhoto").get(function () {
  return this.status === "active" && Boolean(this.photoKey);
});

childSchema.virtual("ageBand").get(function () {
  return this.dateOfBirth ? getAgeBand(this.dateOfBirth) : undefined;
});

childSchema.pre("validate", function () {
  if ((this.isNew || this.isModified("dateOfBirth")) && this.dateOfBirth) {
    if (!getAgeBand(this.dateOfBirth)) {
      this.invalidate(
        "dateOfBirth",
        `Child age must be between ${MIN_CHILD_AGE} and ${MAX_CHILD_AGE}`,
      );
    }
  }
});

childSchema.statics.findOwned = function (childId, familyId) {
  return this.findOne({ _id: childId, familyId });
};

childSchema.index({ familyId: 1, status: 1 });
childSchema.index(
  { loginCodeHash: 1 },
  { unique: true, partialFilterExpression: { loginCodeHash: { $exists: true } } },
);

const Child = mongoose.model("Child", childSchema);
export default Child;
