// "Confirm it's you" (design section 8): a change to somebody's account asks for the signed-in
// person's own password again, so a session left open cannot do it. Use it after validate(), with
// reauthLimiter before it.
import bcrypt from "bcrypt";
import User from "../../features/accounts/models/User.js";
import { recordAudit } from "../security/audit.js";

/** Goes on only with the account's own password. */
export default async function confirmPassword(req, res, next) {
  const { password, ...body } = req.body;
  const user = await User.findById(req.user._id).select("+passwordHash").lean();
  if (user && (await bcrypt.compare(String(password), user.passwordHash))) {
    // Not needed any more, so nothing after this can save it or log it
    req.body = body;
    return next();
  }

  try {
    await recordAudit({
      actor: req.user,
      action: "access.denied",
      result: "denied",
      meta: { reason: `wrong password: ${req.method} ${req.baseUrl}`.slice(0, 200) },
    });
  } catch (error) {
    console.error("Failed to record audit event:", error.message);
  }
  // 403 and not 401: the web app treats a 401 as "signed out"
  return res
    .status(403)
    .json({ status: "fail", error: "wrong_password", message: "The password is incorrect" });
}
