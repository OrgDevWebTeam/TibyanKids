// A parent changes the email of a verified account. The new address is kept aside until its code is
// typed: until then they sign in, and get their emails, with the old one.
import User from "../models/User.js";
import { recordAudit } from "../../../shared/security/audit.js";
import {
  MAX_EMAIL_CHANGE_ATTEMPTS,
  createEmailChangeCode,
  emailChangeCodeMatches,
} from "../../../shared/security/emailChangeCode.js";
import { inTransaction } from "../../../shared/database/inTransaction.js";
import { mailer } from "../../../shared/email/mailer.js";

/** Answers with an error the page knows by its code. */
const refuse = (res, status, error, message, more) =>
  res.status(status).json({ status: "fail", error, message, ...more });

/** The answer when another account has the email. */
const emailTaken = (res) =>
  refuse(res, 409, "email_taken", "This email is already used by another account");
/** The answer when the code is too old. */
const codeExpired = (res) =>
  refuse(res, 400, "code_expired", "This code does not work any more. Ask for a new one");

const FORGET_CHANGE = {
  emailChangeTo: "",
  emailChangeHash: "",
  emailChangeExpiresAt: "",
  emailChangeAttempts: "",
};

/** A new code replaces the old one, with its clock and its attempts. */
async function sendCode(res, userId, email) {
  const { code, fields } = createEmailChangeCode(userId, email);
  await User.updateOne({ _id: userId }, { $set: fields }, { runValidators: true });
  try {
    await mailer.sendEmailChangeCode({ to: email, code });
  } catch (error) {
    // Never the address: it is personal data
    console.error("Failed to send an email change code:", error.message);
    return refuse(res, 503, "email_not_sent", "Could not send the code, try again later");
  }
  return res.status(200).json({ status: "success", message: "A code was sent to the new email" });
}

/** POST /families/me/email. The route has checked the password, or the Google account. */
export async function startEmailChange(req, res) {
  const email = String(req.body.email);
  const user = await User.findById(req.user._id).select("email").lean();
  if (user.email === email) {
    return refuse(res, 400, "same_email", "This is already your email");
  }
  if (await User.exists({ email: { $eq: email } })) return emailTaken(res);
  return sendCode(res, user._id, email);
}

/** POST /families/me/email/resend: another code to the address already asked for. */
export async function resendEmailChange(req, res) {
  const user = await User.findById(req.user._id).select("+emailChangeTo").lean();
  if (!user.emailChangeTo) {
    return refuse(res, 409, "no_email_change", "There is no email change to confirm");
  }
  return sendCode(res, user._id, user.emailChangeTo);
}

/** POST /families/me/email/confirm: the right code makes the new address the account's email. */
export async function confirmEmailChange(req, res) {
  const userId = req.user._id;

  // Counted before the code is checked, in one step, as in verifyEmailCode
  const user = await User.findOneAndUpdate(
    {
      _id: userId,
      emailChangeHash: { $exists: true },
      emailChangeExpiresAt: { $gt: new Date() },
      emailChangeAttempts: { $lt: MAX_EMAIL_CHANGE_ATTEMPTS },
    },
    { $inc: { emailChangeAttempts: 1 } },
    { returnDocument: "after" },
  ).select("+emailChangeTo +emailChangeHash +emailChangeAttempts");
  if (!user) return codeExpired(res);

  const { email: oldEmail, emailChangeTo: email, emailChangeHash } = user;
  if (!emailChangeCodeMatches(userId, email, req.body.code, emailChangeHash)) {
    const attemptsLeft = MAX_EMAIL_CHANGE_ATTEMPTS - user.emailChangeAttempts;
    if (attemptsLeft === 0) return codeExpired(res);
    return refuse(res, 400, "wrong_code", "Wrong code", { attemptsLeft });
  }

  let changed;
  try {
    changed = await inTransaction(async (session) => {
      // Only the code that was checked: a used or replaced one finds nothing
      const updated = await User.findOneAndUpdate(
        { _id: userId, emailChangeHash },
        {
          // The first time stays: it is the day a parent counts as new (features/billing/services/revenue.js)
          $set: { email, emailVerifiedAt: user.emailVerifiedAt ?? new Date() },
          $unset: {
            ...FORGET_CHANGE,
            // A code for a new password went to the old address
            passwordResetHash: "",
            passwordResetExpiresAt: "",
            passwordResetAttempts: "",
          },
        },
        { returnDocument: "after", runValidators: true, session },
      );
      if (!updated) return false;
      // The addresses are not written to the audit log: an email is personal data
      await recordAudit({
        actor: req.user,
        action: "account.email_changed",
        target: { type: "User", id: userId },
        session,
      });
      return true;
    });
  } catch (error) {
    // Another account took the address while the code was on its way
    if (error.code === 11000) return emailTaken(res);
    throw error;
  }
  if (!changed) return codeExpired(res);

  // So the owner of the old address finds out when it was not them
  try {
    await mailer.sendEmailChangedNotice({ to: oldEmail });
  } catch (error) {
    console.error("Failed to send the email change notice:", error.message);
  }
  return res.status(200).json({ status: "success", message: "Email changed", email });
}
