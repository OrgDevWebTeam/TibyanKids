import User from "../models/User.js";
import {
  MAX_CODE_ATTEMPTS,
  codeMatches,
  createVerificationCode,
} from "../../../shared/security/verificationCode.js";
import { mailer } from "../../../shared/email/mailer.js";
import { recordAudit } from "../../../shared/security/audit.js";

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

/** Verifies the account's email with the emailed code. */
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

/** Emails a new verification code. */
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

/** Changes an email that was typed wrong, before it is verified, and sends a new code to it. */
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
