// Log in and sign up with a Google account (docs/contracts/google-sign-in.md), next to the email and
// password. Google has checked the email, so no code is sent.
import { settings } from "../../../shared/settings/platformSettings.js";
import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import Family from "../models/Family.js";
import User from "../models/User.js";
import { noteAudit, recordAudit } from "../../../shared/security/audit.js";
import { refuseClosed } from "../../../shared/security/closedAccount.js";
import { GoogleOffError, GoogleUnavailableError } from "../../../shared/security/googleToken.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { signToken } from "../../../shared/security/token.js";

// As for a forgotten password: staff accounts are not opened by an email address alone (SEC-012)
const GOOGLE_ROLES = ["parent", "teacher"];

/** Answers with an error the page knows by its code. */
const refuse = (res, status, error, message, more) =>
  res.status(status).json({ status: "fail", error, message, ...more });

/** The answer when the email already has an account with a password. */
const emailTaken = (res) =>
  refuse(
    res,
    409,
    "use_password",
    "This email already has an account. Log in with the email and password",
  );

/** What the app gets after a sign-in: the token and the account. */
const loginAnswer = (user) => ({
  status: "success",
  token: signToken(user),
  user: { id: user._id, name: user.name, email: user.email, role: user.role },
});

// Nobody knows this password. "Forgot password?" sets a real one.
const unknownPasswordHash = () => bcrypt.hash(randomBytes(32).toString("base64url"), 10);

/** Reads the Google account from the token, for the two routes. */
export async function readGoogleAccount(req, res, next) {
  const off = () => refuse(res, 503, "google_off", "Google sign-in is not set up");
  const verify = req.app.locals.verifyGoogleToken;
  if (!verify) return off();
  try {
    const account = await verify(req.body.credential);
    if (!account) {
      return refuse(res, 401, "google_token_invalid", "Google sign-in failed, please try again");
    }
    req.googleAccount = account;
  } catch (error) {
    if (error instanceof GoogleOffError) return off();
    if (!(error instanceof GoogleUnavailableError)) throw error;
    console.error(error.message);
    return refuse(res, 503, "google_unavailable", "Google cannot be reached, try again later");
  }
  return next();
}

/** Joins the Google account to the account with the same email, once. */
async function linkGoogle(user, googleId) {
  // A stranger may have typed an email that was never verified, so that password stops working
  const unverified = !user.emailVerifiedAt;
  const passwordHash = unverified ? await unknownPasswordHash() : undefined;
  return inTransaction(async (session) => {
    const linked = await User.findOneAndUpdate(
      {
        _id: user._id,
        role: user.role,
        status: "active",
        emailVerifiedAt: user.emailVerifiedAt,
        email: user.email,
        googleId: { $exists: false },
      },
      {
        $set: {
          googleId,
          ...(unverified && { emailVerifiedAt: new Date(), passwordHash, passwordUnset: true }),
        },
        ...(unverified && {
          $inc: { tokenVersion: 1 },
          $unset: {
            verificationCodeHash: "",
            verificationCodeExpiresAt: "",
            verificationAttempts: "",
            passwordResetHash: "",
            passwordResetExpiresAt: "",
            passwordResetAttempts: "",
            invitedAt: "",
          },
        }),
      },
      { returnDocument: "after", runValidators: true, session },
    );
    if (!linked) return null;
    await recordAudit({
      actor: user,
      action: "account.google_linked",
      target: { type: "User", id: user._id },
      session,
    });
    return linked;
  });
}

/** Signs in with Google; a new parent gets a 404 with their name and email, to accept the policies. */
export async function googleLogin(req, res) {
  const { googleId, email, name, ownsEmail } = req.googleAccount;

  let user = await User.findOne({ googleId: { $eq: googleId } });
  const isLinked = Boolean(user);
  user ??= await User.findOne({ email: { $eq: email } }).select("+googleId");
  if (!user) {
    return refuse(res, 404, "no_account", "There is no account for this Google account yet", {
      profile: { name, email },
    });
  }
  if (!GOOGLE_ROLES.includes(user.role)) {
    return refuse(res, 403, "google_refused", "This account cannot sign in with Google");
  }
  if (user.status !== "active") {
    // Said only to the person whose account it is, as linkGoogle would accept them
    if (isLinked || ownsEmail) return refuseClosed(res, user);
    return refuse(res, 403, "google_refused", "This account cannot sign in with Google");
  }
  if (!isLinked) {
    if (!ownsEmail || user.googleId) return emailTaken(res);
    user = await linkGoogle(user, googleId);
    // It changed at the same moment: the next try reads it again
    if (!user) return refuse(res, 409, "try_again", "The account just changed, try again");
  }
  await noteAudit({
    actor: user,
    action: "account.signed_in",
    target: { type: "User", id: user._id },
    meta: { method: "google" },
  });
  res.status(200).json(loginAnswer(user));
}

/** POST /auth/google/register. Makes the parent and the family, with the email already verified. */
export async function googleRegister(req, res) {
  const { googleId, email } = req.googleAccount;
  const { name, country, policyVersion, childConsent } = req.body;

  const passwordHash = await unknownPasswordHash();
  const now = new Date();
  let created;
  try {
    created = await inTransaction(async (session) => {
      const [user] = await User.create(
        [
          {
            name,
            email,
            googleId,
            passwordHash,
            passwordUnset: true,
            role: "parent",
            preferences: { locale: settings.defaultLanguage },
            country,
            termsAcceptedVersion: policyVersion,
            termsAcceptedAt: now,
            childConsentAt: childConsent ? now : undefined,
            emailVerifiedAt: now,
          },
        ],
        { session },
      );
      const [family] = await Family.create(
        [{ name: `${name}'s Family`, parentId: user._id, locale: settings.defaultLanguage }],
        {
          session,
        },
      );
      await recordAudit({
        actor: user,
        action: "account.registered",
        target: { type: "User", id: user._id },
        meta: { method: "google" },
        session,
      });
      return { user, family };
    });
  } catch (error) {
    if (error.code === 11000) return emailTaken(res);
    throw error;
  }

  const { user, family } = created;
  res.status(201).json({ ...loginAnswer(user), family: { id: family._id, name: family.name } });
}
