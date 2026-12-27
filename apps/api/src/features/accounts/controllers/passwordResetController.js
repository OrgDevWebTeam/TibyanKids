// A forgotten password (FR-AUTH-002): ask for a code by email, then use it to set a new password.
// Both routes are open to anyone, so neither may tell whether an email has an account here.
import bcrypt from "bcrypt";
import User from "../models/User.js";
import { noteAudit, recordAudit } from "../../../shared/security/audit.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { mailer } from "../../../shared/email/mailer.js";
import {
  INVITE_CODE_HOURS,
  MAX_RESET_ATTEMPTS,
  MAX_RESET_CODES,
  RESET_CODE_MINUTES,
  createResetCode,
  resetCodeMatches,
} from "../../../shared/security/resetCode.js";

const MINUTE_MS = 60 * 1000;

// Staff accounts are not reset by email alone: whoever runs the platform does that (SEC-012). Only
// their first password is set this way, after an admin made the account (adminUserController).
const RESETTABLE_ROLES = ["parent", "teacher"];

const accountOf = (email) => ({
  email: { $eq: String(email) },
  status: "active",
  $and: [{ $or: [{ role: { $in: RESETTABLE_ROLES } }, { invitedAt: { $type: "date" } }] }],
});

/**
 * Makes and sends a code, when this email has an account that may ask for one now. Gives the account, or null when nothing was sent. A
 * staff member who still waits for their first password gets the invitation, whose code lasts longer.
 * `recovered`: an admin just recovered the account, so its email says so and opens the code's page.
 */
export async function sendResetCode(email, { recovered = false } = {}) {
  const account = await User.findOne(accountOf(email)).select("role invitedAt").lean();
  if (!account) return null;

  const { invitedAt } = account;
  const minutes = invitedAt ? INVITE_CODE_HOURS * 60 : RESET_CODE_MINUTES;
  const { code, hash } = createResetCode(account._id);
  const now = new Date();
  // The limit is part of the same step that saves the code, so requests sent at the same moment
  // cannot pass it together. The list keeps the last 5 times: the first one must be an hour old.
  const user = await User.findOneAndUpdate(
    {
      ...accountOf(email),
      _id: account._id,
      // Still waiting: the longer time is for a first password only
      ...(invitedAt ? { invitedAt } : {}),
      $or: [
        { [`passwordResetSentAt.${MAX_RESET_CODES - 1}`]: { $exists: false } },
        { "passwordResetSentAt.0": { $lte: new Date(now.getTime() - 60 * MINUTE_MS) } },
      ],
    },
    {
      $set: {
        passwordResetHash: hash,
        passwordResetExpiresAt: new Date(now.getTime() + minutes * MINUTE_MS),
        passwordResetAttempts: 0,
      },
      $push: { passwordResetSentAt: { $each: [now], $slice: -MAX_RESET_CODES } },
    },
    { returnDocument: "after" },
  );
  if (!user) return null;
  if (invitedAt) await mailer.sendStaffInviteEmail({ to: user.email, code, role: user.role });
  else if (recovered) await mailer.sendAccountRecoveredEmail({ to: user.email, code });
  else await mailer.sendPasswordResetEmail({ to: user.email, code });
  return user;
}

/**
 * POST /auth/forgot-password. The answer is always the same and goes out before the work starts, so
 * neither its text nor its time says whether the email has an account.
 */
export async function forgotPassword(req, res) {
  res.status(200).json({
    status: "success",
    message: "If this email has an account, a code was sent to it",
  });
  try {
    const user = await sendResetCode(req.body.email);
    // Anyone can type an email, so it is not said to be the owner who asked
    if (user) {
      await noteAudit({
        action: "account.password_reset_requested",
        target: { type: "User", id: user._id },
      });
    }
  } catch (error) {
    // Never the address: it is personal data
    console.error("Failed to send a password reset code:", error.message);
  }
}

/**
 * POST /auth/reset-password. Signs out every device, and the person then signs in with the new
 * password. Wrong, expired, used up and unknown all get the same answer.
 */
export async function resetPassword(req, res) {
  const { email, code, newPassword } = req.body;
  const refuse = () =>
    res.status(400).json({
      status: "fail",
      message: "This code is wrong or has expired. Check it or ask for a new one",
    });

  // Counted before the code is checked, in one step, as in verifyEmailCode
  const user = await User.findOneAndUpdate(
    {
      ...accountOf(email),
      passwordResetHash: { $exists: true },
      passwordResetExpiresAt: { $gt: new Date() },
      passwordResetAttempts: { $lt: MAX_RESET_ATTEMPTS },
    },
    { $inc: { passwordResetAttempts: 1 } },
    { returnDocument: "after" },
  ).select("+passwordResetHash +invitedAt");
  if (!user || !resetCodeMatches(user._id, code, user.passwordResetHash)) {
    await noteAudit({
      action: "account.password_reset",
      result: "denied",
      ...(user && { target: { type: "User", id: user._id } }),
      meta: { reason: "wrong_code" },
    });
    return refuse();
  }

  const passwordHash = await bcrypt.hash(newPassword, 10);
  const changed = await inTransaction(async (session) => {
    const now = new Date();
    // Only the code that was checked: a used or replaced one finds nothing. The same role too: a
    // teacher who was just made an admin must not be reset by email.
    const updated = await User.findOneAndUpdate(
      {
        _id: user._id,
        role: user.role,
        status: "active",
        passwordResetHash: user.passwordResetHash,
      },
      {
        // For a new staff member the code also proves that the email is theirs
        $set: {
          passwordHash,
          passwordChangedAt: now,
          ...(user.invitedAt && { emailVerifiedAt: now }),
        },
        $inc: { tokenVersion: 1 },
        $unset: {
          passwordResetHash: "",
          passwordResetExpiresAt: "",
          passwordResetAttempts: "",
          invitedAt: "",
          passwordUnset: "",
        },
      },
      { returnDocument: "after", runValidators: true, session },
    );
    if (!updated) return false;
    await recordAudit({
      actor: user,
      action: "account.password_reset",
      target: { type: "User", id: user._id },
      session,
    });
    return true;
  });
  if (!changed) return refuse();

  res
    .status(200)
    .json({ status: "success", message: "Password changed. Sign in with the new one" });
}
