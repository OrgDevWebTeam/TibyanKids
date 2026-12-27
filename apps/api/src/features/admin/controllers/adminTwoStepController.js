// The second step of an admin's sign-in: a code by email after the right password, while the platform
// admin has it on (docs/contracts/admin-two-step.md). And the proof, before it is turned on, that these
// codes reach the admin who does it.
import User from "../../accounts/models/User.js";
import { hideEmail } from "../../billing/services/paypalAnswers.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import { ADMIN_ROLES } from "../../../shared/security/adminActivity.js";
import {
  ADMIN_CODE_MINUTES,
  createAdminCode,
  renewAdminCode,
  useAdminCode,
} from "../../../shared/security/adminCode.js";
import { noteAudit } from "../../../shared/security/audit.js";
import { isNobodys, mailer } from "../../../shared/email/mailer.js";
import { signToken } from "../../../shared/security/token.js";

/** Answers with an error the page knows by its code. */
const refuse = (res, status, error, message, more) =>
  res.status(status).json({ status: "fail", error, message, ...more });
/** The answer when too many codes were sent. */
const tooMany = (res) =>
  refuse(res, 429, "too_many_codes", "Too many codes were sent. Try again in 15 minutes");

/** Whether this account needs a code after its password. */
export const needsTwoSteps = (user) => settings.adminTwoStep && ADMIN_ROLES.includes(user.role);

/** Sends it, or answers 503. False only for a test address on a laptop, whose code is just printed. */
async function deliverCode(res, mail) {
  try {
    return { sent: await mailer.sendAdminCodeEmail(mail) };
  } catch (error) {
    console.error("Failed to send an admin's sign-in code:", error.message);
    refuse(res, 503, "code_not_sent", "The code could not be sent, try again");
    return null;
  }
}

/** The answer of POST /auth/login instead of a token. Only after the right password. */
export async function askForCode(res, user) {
  const made = await createAdminCode("sign-in", user);
  if (!made) return tooMany(res);
  const delivery = await deliverCode(res, { to: user.email, code: made.code });
  if (!delivery) return undefined;
  return res.status(200).json({
    status: "success",
    twoStep: {
      challenge: made.challenge,
      email: hideEmail(user.email),
      minutes: ADMIN_CODE_MINUTES,
      ...delivery,
    },
  });
}

/** POST /auth/login/resend */
export async function resendLoginCode(req, res) {
  const renewed = await renewAdminCode(req.body.challenge);
  if (renewed === "expired")
    return refuse(res, 400, "sign_in_again", "This sign-in has expired. Log in again");
  if (renewed === "limited") return tooMany(res);
  const delivery = await deliverCode(res, { to: renewed.saved.email, code: renewed.code });
  if (!delivery) return undefined;
  return res.status(200).json({ status: "success", ...delivery });
}

/** POST /auth/login/verify: the token, for the right code. */
export async function verifyLoginCode(req, res) {
  const { challenge, code } = req.body;
  const { ok, saved, left } = await useAdminCode({ challenge }, code);
  const target = saved && { type: "User", id: saved.userId };
  if (!ok) {
    await noteAudit({
      action: "account.sign_in_failed",
      result: "denied",
      ...(target && { target }),
      meta: { reason: "wrong_code" },
    });
    return left > 0
      ? refuse(res, 400, "wrong_code", "This code is wrong", { attemptsLeft: left })
      : refuse(res, 400, "code_expired", "This code no longer works. Ask for a new one");
  }
  // The account as it is now: it may have been closed, or its password changed, since the first step
  const user = await User.findOne({
    _id: saved.userId,
    email: saved.email,
    status: "active",
    role: { $in: ADMIN_ROLES },
    emailVerifiedAt: { $ne: null },
  });
  if (!user || (user.tokenVersion ?? 0) !== saved.tokenVersion)
    return refuse(res, 400, "sign_in_again", "This sign-in has expired. Log in again");
  await noteAudit({
    actor: user,
    action: "account.signed_in",
    target,
    meta: { method: "password_and_code" },
  });
  return res.status(200).json({
    status: "success",
    token: signToken(user),
    user: { id: user._id, name: user.name, email: user.email, role: user.role },
  });
}

/** The signed-in admin, with the email the codes go to. */
const me = (req) => User.findById(req.user._id).select("email tokenVersion +twoStepEmail");

/** Whether a code reached the address this admin has now. */
export async function codesReach(userId) {
  const user = await User.findById(userId).select("email +twoStepEmail").lean();
  return Boolean(user?.twoStepEmail) && user.twoStepEmail === user.email;
}

/** GET /admin/two-step */
export async function getTwoStep(req, res) {
  const user = await me(req);
  const others = await User.find({
    _id: { $ne: user._id },
    role: { $in: ADMIN_ROLES },
    status: "active",
  })
    .select("email")
    .lean();
  res.set("Cache-Control", "no-store").json({
    status: "success",
    email: user.email,
    confirmed: user.twoStepEmail === user.email,
    // Admins who could not sign in any more: no email can reach an address such as name@example.com
    unreachable: others.filter(({ email }) => isNobodys(email)).length,
  });
}

/** POST /admin/two-step/code: a code to the admin's own address. */
export async function sendTwoStepCode(req, res) {
  const user = await me(req);
  const made = await createAdminCode("check", user);
  if (!made) return tooMany(res);
  const delivery = await deliverCode(res, { to: user.email, code: made.code, check: true });
  if (!delivery) return undefined;
  return res.set("Cache-Control", "no-store").json({ status: "success", ...delivery });
}

/** POST /admin/two-step/confirm */
export async function confirmTwoStep(req, res) {
  const { ok, saved, left } = await useAdminCode(
    { purpose: "check", userId: req.user._id },
    req.body.code,
  );
  if (!ok)
    return left > 0
      ? refuse(res, 400, "wrong_code", "This code is wrong", { attemptsLeft: left })
      : refuse(res, 400, "code_expired", "This code no longer works. Ask for a new one");
  // Only the address the code went to
  await User.updateOne(
    { _id: req.user._id, email: saved.email },
    { $set: { twoStepEmail: saved.email } },
  );
  return res.json({ status: "success", confirmed: await codesReach(req.user._id) });
}
