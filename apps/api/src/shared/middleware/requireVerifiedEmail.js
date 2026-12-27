import { recordAudit } from "../security/audit.js";

/** FR-AUTH-001: an account with an unverified email can do nothing but verify it. Part of authenticate. */
export default async function requireVerifiedEmail(req, res, next) {
  if (req.user.emailVerified) {
    return next();
  }

  try {
    await recordAudit({
      actor: req.user,
      action: "access.denied",
      result: "denied",
      meta: { reason: "email not verified" },
    });
  } catch (error) {
    console.error("Failed to record audit event:", error.message);
  }

  return res.status(403).json({
    status: "fail",
    error: "email_not_verified",
    message: "Verify your email address before continuing",
  });
}
