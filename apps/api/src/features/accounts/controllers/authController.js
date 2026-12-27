import { settings } from "../../../shared/settings/platformSettings.js";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import User from "../models/User.js";
import Family from "../models/Family.js";
import { signToken } from "../../../shared/security/token.js";
import {
  MAX_CODE_ATTEMPTS,
  codeMatches,
  createVerificationCode,
} from "../../../shared/security/verificationCode.js";
import { mailer } from "../../../shared/email/mailer.js";
import { noteAudit, recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { askForCode, needsTwoSteps } from "../../admin/controllers/adminTwoStepController.js";
import { refuseClosed } from "../../../shared/security/closedAccount.js";

const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

export async function registerParent(req, res) {
  const { name, email, password, country, policyVersion, childConsent } = req.body;

  const passwordHash = await bcrypt.hash(password, 10);
  // The id is made here, because the code's hash includes it
  const userId = new mongoose.Types.ObjectId();
  const verification = createVerificationCode(userId);

  const session = await mongoose.startSession();
  let user;
  let family;

  try {
    await session.withTransaction(async () => {
      [user] = await User.create(
        [
          {
            _id: userId,
            name,
            email,
            passwordHash,
            role: "parent",
            preferences: { locale: settings.defaultLanguage },
            country,
            termsAcceptedVersion: policyVersion,
            termsAcceptedAt: new Date(),
            childConsentAt: childConsent ? new Date() : undefined,
            ...verification.fields,
          },
        ],
        { session },
      );
      [family] = await Family.create(
        [{ name: `${name}'s Family`, parentId: user._id, locale: settings.defaultLanguage }],
        {
          session,
        },
      );
      await recordAudit({
        actor: user,
        action: "account.registered",
        target: { type: "User", id: user._id },
        meta: { method: "password" },
        session,
      });
    });
  } finally {
    await session.endSession();
  }

  // The email goes out after the account is saved. A failed email must not undo the registration.
  try {
    await mailer.sendVerificationEmail({ to: user.email, code: verification.code });
  } catch (error) {
    console.error("Failed to send verification email:", error.message);
  }

  res.status(201).json({
    status: "success",
    token: signToken(user),
    user: { id: user._id, name: user.name, email: user.email, role: user.role },
    family: { id: family._id, name: family.name },
  });
}

export async function login(req, res) {
  const { email, password } = req.body;

  const user = await User.findOne({ email: String(email) }).select("+passwordHash");

  const passwordMatches = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  if (!user || !passwordMatches) {
    // Written for an unknown email too, without the email: the answer must take the same time
    await noteAudit({
      action: "account.sign_in_failed",
      result: "denied",
      ...(user && { target: { type: "User", id: user._id } }),
      meta: { reason: user ? "wrong_password" : "unknown_email" },
    });
    return res.status(401).json({ status: "fail", message: "Invalid email or password" });
  }
  // Only after the right password, so a stranger never learns what happened to an account
  if (user.status !== "active") return refuseClosed(res, user);

  const account = {
    token: signToken(user),
    user: { id: user._id, name: user.name, email: user.email, role: user.role },
  };
  // Only after the right password, so this never tells a stranger who has an account. Until the
  // email is verified the token opens nothing but the verification routes (authenticate.js): a
  // parent who closed the page before typing the code can still ask for a new one.
  if (!user.emailVerifiedAt) {
    return res.status(403).json({
      status: "fail",
      error: "email_not_verified",
      message: "Verify your email address to sign in",
      ...account,
    });
  }
  if (needsTwoSteps(user)) return askForCode(res, user);
  await noteAudit({
    actor: user,
    action: "account.signed_in",
    target: { type: "User", id: user._id },
    meta: { method: "password" },
  });
  res.status(200).json({ status: "success", ...account });
}

// Why a code was refused, for a code that was not tried. Wrong codes have their own answer.
async function refusalReason(userId) {
  const user = await User.findById(userId).select(
    "+verificationCodeHash +verificationCodeExpiresAt +verificationAttempts",
  );
  if (!user.verificationCodeHash) return "There is no code for this account. Ask for a new one";
  if (user.verificationAttempts >= MAX_CODE_ATTEMPTS) {
    return "Too many wrong codes. Ask for a new one";
  }
  return "This code has expired. Ask for a new one";
}

export async function verifyEmailCode(req, res) {
  const userId = req.user._id;

  if (req.user.emailVerified) {
    return res.status(409).json({ status: "fail", message: "Email is already verified" });
  }

  // The attempt is counted BEFORE the code is checked, in one atomic step that only succeeds
  // while the code is unused, unexpired and has attempts left. Guesses sent at the same moment
  // are each counted, so no more than 5 can ever be checked.
  const user = await User.findOneAndUpdate(
    {
      _id: userId,
      emailVerifiedAt: null,
      verificationCodeHash: { $exists: true },
      verificationCodeExpiresAt: { $gt: new Date() },
      verificationAttempts: { $lt: MAX_CODE_ATTEMPTS },
    },
    { $inc: { verificationAttempts: 1 } },
    { new: true },
  ).select("+verificationCodeHash +verificationAttempts");

  if (!user) {
    return res.status(400).json({ status: "fail", message: await refusalReason(userId) });
  }

  if (!codeMatches(userId, req.body.code, user.verificationCodeHash)) {
    const attemptsLeft = MAX_CODE_ATTEMPTS - user.verificationAttempts;
    return res.status(400).json({
      status: "fail",
      message: attemptsLeft > 0 ? "Wrong code" : "Too many wrong codes. Ask for a new one",
      attemptsLeft,
    });
  }

  // Only the code that was checked can verify: if a new one was sent meanwhile, this matches nothing
  const result = await User.updateOne(
    { _id: userId, emailVerifiedAt: null, verificationCodeHash: user.verificationCodeHash },
    {
      $set: { emailVerifiedAt: new Date() },
      $unset: { verificationCodeHash: "", verificationCodeExpiresAt: "", verificationAttempts: "" },
    },
  );
  if (result.modifiedCount === 0) {
    return res.status(400).json({ status: "fail", message: "Wrong code" });
  }

  res.status(200).json({ status: "success", message: "Email verified" });
}

export async function resendVerification(req, res) {
  const user = await User.findById(req.user._id);

  if (user.emailVerifiedAt) {
    return res.status(409).json({ status: "fail", message: "Email is already verified" });
  }

  // A new code replaces the old one, so it stops working, and the attempts and the clock start again
  const verification = createVerificationCode(user._id);
  user.set(verification.fields);
  await user.save();

  try {
    await mailer.sendVerificationEmail({ to: user.email, code: verification.code });
  } catch (error) {
    console.error("Failed to send verification email:", error.message);
    return res.status(503).json({
      status: "fail",
      message: "Could not send the verification email, please try again later",
    });
  }

  res.status(200).json({ status: "success", message: "Verification code sent" });
}

const EMAIL_IN_USE = "This email is already used by another account";

// A parent who typed the wrong email can fix it before verifying. The account, its family and its
// sign-in token stay the same: only the email changes, and a new code goes to the new address.
export async function changeEmail(req, res) {
  // The validation already makes it a string. String() and $eq make sure, here too, that it is
  // only ever used as a value and never read as a query operator such as { "$ne": "" }.
  const email = String(req.body.email);
  const user = await User.findById(req.user._id);

  if (user.emailVerifiedAt) {
    return res
      .status(409)
      .json({ status: "fail", message: "Email is already verified, so it cannot be changed" });
  }
  if (user.email === email) {
    return res.status(400).json({ status: "fail", message: "This is already your email" });
  }
  if (await User.exists({ email: { $eq: email } })) {
    return res.status(409).json({ status: "fail", message: EMAIL_IN_USE });
  }

  // A new code replaces the old one, so the code sent to the old address stops working.
  // The condition makes it fail if the email was verified in the meantime.
  const verification = createVerificationCode(user._id);
  let updated;
  try {
    updated = await User.findOneAndUpdate(
      { _id: user._id, emailVerifiedAt: null },
      {
        $set: { email, ...verification.fields },
        // A code for a new password went to the old address
        $unset: { passwordResetHash: "", passwordResetExpiresAt: "", passwordResetAttempts: "" },
      },
      { new: true, runValidators: true },
    );
  } catch (error) {
    // Another account took the address between the check and the change
    if (error.code === 11000) {
      return res.status(409).json({ status: "fail", message: EMAIL_IN_USE });
    }
    throw error;
  }
  if (!updated) {
    return res
      .status(409)
      .json({ status: "fail", message: "Email is already verified, so it cannot be changed" });
  }

  // The addresses are not written to the audit log: an email is personal data
  try {
    await recordAudit({
      actor: req.user,
      action: "account.email_changed",
      target: { type: "User", id: user._id },
    });
  } catch (error) {
    console.error("Failed to record audit event:", error.message);
  }

  try {
    await mailer.sendVerificationEmail({ to: updated.email, code: verification.code });
  } catch (error) {
    console.error("Failed to send verification email:", error.message);
    return res.status(503).json({
      status: "fail",
      message: "Your email was changed, but the code could not be sent. Ask for a new code",
    });
  }

  res.status(200).json({
    status: "success",
    message: "Email changed. A new code was sent",
    user: { id: updated._id, name: updated.name, email: updated.email, role: updated.role },
  });
}

/**
 * PATCH /auth/password, for any signed-in user. Every login made before the change stops working,
 * on every device. The answer has a new token, so the device that made the change stays signed in.
 */
export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.body;
  const user = await User.findById(req.user._id).select("+passwordHash");
  // 403 and not 401: the web app treats a 401 as "signed out"
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    await noteAudit({
      actor: req.user,
      action: "account.password_changed",
      result: "denied",
      target: { type: "User", id: user._id },
      meta: { reason: "wrong_password" },
    });
    return res.status(403).json({ status: "fail", message: "The current password is incorrect" });
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const updated = await inTransaction(async (session) => {
    // Only while the password is still the one just checked: of two changes sent at the same
    // moment, the second finds nothing
    const changed = await User.findOneAndUpdate(
      { _id: user._id, passwordHash: user.passwordHash },
      { $set: { passwordHash, passwordChangedAt: new Date() }, $inc: { tokenVersion: 1 } },
      { returnDocument: "after", runValidators: true, session },
    );
    if (!changed) return null;
    await recordAudit({
      actor: req.user,
      action: "account.password_changed",
      target: { type: "User", id: user._id },
      session,
    });
    return changed;
  });
  if (!updated) {
    return res
      .status(409)
      .json({ status: "fail", message: "The password was just changed, sign in again" });
  }

  res.status(200).json({
    status: "success",
    message: "Password changed",
    token: signToken(updated),
    passwordChangedAt: updated.passwordChangedAt,
  });
}
