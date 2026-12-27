import mongoose from "mongoose";
import { LANGUAGES, ROLES, USER_NAME_MAX_LENGTH } from "../../../shared/constants.js";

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

    // The Google account that signs in to this one (its "sub", which never changes). Unset = none.
    googleId: { type: String, unique: true, sparse: true, select: false },

    // The account was made or taken over with Google, so nobody knows its password. Removed once a
    // password is chosen with "Forgot password?".
    passwordUnset: { type: Boolean, select: false },

    role: { type: String, enum: ROLES, default: "parent", required: true },

    // suspended: held back for now. deactivated: closed by an admin. Neither can sign in, nothing is
    // deleted, and an admin can open both again.
    status: { type: String, enum: ["active", "suspended", "deactivated"], default: "active" },

    country: { type: String, trim: true, maxlength: 60 },

    termsAcceptedVersion: { type: String, trim: true, maxlength: 50 },

    termsAcceptedAt: { type: Date },

    // When the parent consented, at sign-up, to their children's data and voice recordings. Unset =
    // an account from before the sign-up form asked. The consent itself is recorded child by child
    // (ConsentRecord), once the parent adds one.
    childConsentAt: { type: Date },

    emailVerifiedAt: { type: Date, default: null },

    // The email verification code (src/shared/security/verificationCode.js). Only its keyed hash is kept.
    verificationCodeHash: { type: String, select: false },

    verificationCodeExpiresAt: { type: Date, select: false },

    // Codes tried since the last one was sent. At 5 the code stops working.
    verificationAttempts: { type: Number, min: 0, select: false },

    // The code for a forgotten password (src/shared/security/resetCode.js): its keyed hash, the codes tried
    // since it was sent, and when the last 5 codes were sent
    passwordResetHash: { type: String, select: false },
    passwordResetExpiresAt: { type: Date, select: false },
    passwordResetAttempts: { type: Number, min: 0, select: false },
    passwordResetSentAt: { type: [Date], default: undefined, select: false },

    // A new email waiting for its code (src/shared/security/emailChangeCode.js): the address, the code's keyed
    // hash and the codes tried since it was sent
    emailChangeTo: { type: String, lowercase: true, trim: true, maxlength: 254, select: false },
    emailChangeHash: { type: String, select: false },
    emailChangeExpiresAt: { type: Date, select: false },
    emailChangeAttempts: { type: Number, min: 0, select: false },

    // The address at which a code reached this admin (adminTwoStepController.js)
    twoStepEmail: { type: String, select: false },

    // Set while a staff account made by an admin waits for its first password, then removed
    invitedAt: { type: Date, select: false },

    // When the person last used the account, to 5 minutes (src/shared/security/lastActive.js). A child's own
    // login does not count. Unset = not since this was first kept.
    lastActiveAt: { type: Date, select: false },

    // The countries and time zones the account was used from in the last day (accountPlaces.js).
    // Never an address. sharedLoginAt is when they last raised a support flag.
    recentPlaces: {
      type: [{ _id: false, country: String, timeZone: String, at: Date }],
      default: undefined,
      select: false,
    },
    sharedLoginAt: { type: Date, select: false },

    // When the password was last changed. null = never, since sign-up.
    passwordChangedAt: { type: Date, default: null },

    // Goes up by 1 at each password change, so the login tokens made before it can be refused. A
    // number and not passwordChangedAt: token times are whole seconds, so a token made in the same
    // second as the change could not be told from an older one.
    tokenVersion: { type: Number, min: 0, default: 0 },

    // The user's own settings: language (teacher settings, FE-08), the parent's and the content
    // admin's notification switches. A parent's site language stays on the family (Family.locale).
    preferences: {
      locale: { type: String, enum: LANGUAGES, default: "ar" },
      notifications: {
        dailyReminder: { type: Boolean, default: true },
        weeklyReport: { type: Boolean, default: true },
        teacherNotes: { type: Boolean, default: true },
        // Marketing: off until the parent turns it on
        productNews: { type: Boolean, default: false },
        // The content admin's (Admin profile, tibyan v2 "content admin" 434-168251): the review
        // decisions on their content, and reports about it
        reviewDecisions: { type: Boolean, default: true },
        contentReports: { type: Boolean, default: true },
      },
      // When the parent turned product news on, the proof of their consent. null while it is off.
      productNewsConsentAt: { type: Date, default: null },
      // When they pressed the link in an offer that stops offers. null: they can get offers
      offersStoppedAt: { type: Date, default: null },
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        delete ret.passwordHash;
        delete ret.googleId;
        delete ret.passwordUnset;
        delete ret.verificationCodeHash;
        delete ret.verificationCodeExpiresAt;
        delete ret.verificationAttempts;
        delete ret.passwordResetHash;
        delete ret.passwordResetExpiresAt;
        delete ret.passwordResetAttempts;
        delete ret.passwordResetSentAt;
        delete ret.emailChangeTo;
        delete ret.emailChangeHash;
        delete ret.emailChangeExpiresAt;
        delete ret.emailChangeAttempts;
        delete ret.twoStepEmail;
        delete ret.invitedAt;
        delete ret.lastActiveAt;
        delete ret.recentPlaces;
        delete ret.sharedLoginAt;
        delete ret.tokenVersion;
        delete ret.__v;
        return ret;
      },
    },
  },
);

userSchema.index({ role: 1, status: 1 });
// The dashboard's active users
userSchema.index({ lastActiveAt: 1 }, { sparse: true });

const User = mongoose.model("User", userSchema);
export default User;
