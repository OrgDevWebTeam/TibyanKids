import mongoose from "mongoose";
import { LANGUAGES, ROLES, THEMES, USER_NAME_MAX_LENGTH } from "../constants/index.js";

const userSchema = new mongoose.Schema(
  {
    name: { type: String, trim: true, maxlength: USER_NAME_MAX_LENGTH },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },

    passwordHash: { type: String, required: true, select: false },

    role: { type: String, enum: ROLES, default: "parent", required: true },

    status: { type: String, enum: ["active", "suspended"], default: "active" },

    country: { type: String, trim: true, maxlength: 60 },

    termsAcceptedVersion: { type: String, trim: true, maxlength: 50 },

    termsAcceptedAt: { type: Date },

    emailVerifiedAt: { type: Date, default: null },

    // The email verification code (src/utils/verificationCode.js). Only its keyed hash is kept.
    verificationCodeHash: { type: String, select: false },

    verificationCodeExpiresAt: { type: Date, select: false },

    // Codes tried since the last one was sent. At 5 the code stops working.
    verificationAttempts: { type: Number, min: 0, select: false },

    // When the password was last changed. null = never, since sign-up.
    passwordChangedAt: { type: Date, default: null },

    // Goes up by 1 at each password change, so the login tokens made before it can be refused. A
    // number and not passwordChangedAt: token times are whole seconds, so a token made in the same
    // second as the change could not be told from an older one.
    tokenVersion: { type: Number, min: 0, default: 0 },

    // The user's own settings: language and theme (teacher settings, FE-08) and the parent's
    // notification switches. A parent's site language stays on the family (Family.locale).
    preferences: {
      locale: { type: String, enum: LANGUAGES, default: "ar" },
      theme: { type: String, enum: THEMES, default: "light" },
      notifications: {
        dailyReminder: { type: Boolean, default: true },
        weeklyReport: { type: Boolean, default: true },
        teacherNotes: { type: Boolean, default: true },
        // Marketing: off until the parent turns it on
        productNews: { type: Boolean, default: false },
      },
      // When the parent turned product news on, the proof of their consent. null while it is off.
      productNewsConsentAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.passwordHash;
        delete ret.verificationCodeHash;
        delete ret.verificationCodeExpiresAt;
        delete ret.verificationAttempts;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.index({ role: 1, status: 1 });

const User = mongoose.model("User", userSchema);
export default User;
