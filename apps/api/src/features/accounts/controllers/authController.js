import { settings } from "../../../shared/settings/platformSettings.js";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import User from "../models/User.js";
import Family from "../models/Family.js";
import { signToken } from "../../../shared/security/token.js";
import { createVerificationCode } from "../../../shared/security/verificationCode.js";
import { mailer } from "../../../shared/email/mailer.js";
import { noteAudit, recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { askForCode, needsTwoSteps } from "../../admin/controllers/adminTwoStepController.js";
import { refuseClosed } from "../../../shared/security/closedAccount.js";

const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);

/** Creates the parent's account with its family and consent, and emails the code. */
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

/** Signs in with email and password; an admin may need an emailed code as well. */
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

/** Changes the password; every other device is signed out, this one gets a new token. */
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
