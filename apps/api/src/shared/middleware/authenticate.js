import jwt from "jsonwebtoken";
import { isChildLocked } from "../../features/billing/services/planLimits.js";
import config from "../settings/env.js";
import { loadSettings } from "../settings/platformSettings.js";
import Child from "../../features/children/models/Child.js";
import User from "../../features/accounts/models/User.js";
import { placeOf } from "../security/accountPlaces.js";
import { ADMIN_ROLES, keepAdminSession } from "../security/adminActivity.js";
import { recordAudit } from "../security/audit.js";
import { childMayCall } from "../security/childAccess.js";
import { noteActive } from "../security/lastActive.js";
import requireVerifiedEmail from "./requireVerifiedEmail.js";

// A child's own login: it must still be good, and may only do what is on the child's list
async function authenticateChild(req, res, next, { payload, user }) {
  const child = await Child.findById(payload.childId)
    .select("+loginVersion status familyId")
    .lean();
  if (
    user.role !== "parent" ||
    child?.status !== "active" ||
    (child.loginVersion ?? 0) !== payload.childVersion ||
    // The family's plan has no place for this child now
    (await isChildLocked(child._id, child.familyId))
  ) {
    return res.status(401).json({ status: "fail", message: "Invalid or expired token" });
  }

  // _id is the parent's account, which the family and the rate limits are found by
  req.user = {
    _id: user._id,
    role: "child",
    childId: child._id,
    emailVerified: Boolean(user.emailVerifiedAt),
  };
  if (childMayCall({ method: req.method, url: req.originalUrl }, child._id)) return next();

  try {
    await recordAudit({
      actor: req.user,
      action: "access.denied",
      result: "denied",
      target: { type: "Child", id: child._id },
      meta: { reason: `${req.method} ${req.baseUrl}`.slice(0, 200) },
    });
  } catch (error) {
    console.error("Failed to record audit event:", error.message);
  }
  return res
    .status(403)
    .json({ status: "fail", message: "You do not have permission to perform this action" });
}

/** Finds the account of the token, and refuses a bad or old one. */
async function checkToken(req, res, next, { allowUnverified }) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ status: "fail", message: "Authentication required" });
  }

  const token = header.slice(7);

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ status: "fail", message: "Invalid or expired token" });
  }

  // Only for a token of ours, so a visitor is refused without the database. Every check below can
  // depend on a setting: when they cannot be read, the request ends here
  await loadSettings();

  const user = await User.findById(payload.userId).select(
    "role status emailVerifiedAt tokenVersion lastActiveAt recentPlaces",
  );

  if (!user || user.status !== "active") {
    return res.status(401).json({ status: "fail", message: "Invalid or inactive account" });
  }

  // A token from before the last password change. Tokens made before this check existed carry no
  // version and count as 0, like an account whose password never changed.
  if ((payload.tokenVersion ?? 0) !== (user.tokenVersion ?? 0)) {
    return res.status(401).json({ status: "fail", message: "Invalid or expired token" });
  }

  if (ADMIN_ROLES.includes(user.role) && !(await keepAdminSession(token, payload))) {
    return res
      .status(401)
      .json({ status: "fail", error: "session_idle", message: "Signed out after inactivity" });
  }

  // Present at all, whatever its value: such a token can never count as the parent's
  if ("childId" in payload) return authenticateChild(req, res, next, { payload, user });

  await noteActive(user, placeOf(req));
  req.user = {
    _id: user._id,
    role: user.role,
    emailVerified: Boolean(user.emailVerifiedAt),
  };
  req.authenticatedVersion = user.tokenVersion ?? 0;
  return allowUnverified ? next() : requireVerifiedEmail(req, res, next);
}

/** A signed-in account with a verified email. Every private route uses this one. */
export default function authenticate(req, res, next) {
  return checkToken(req, res, next, { allowUnverified: false });
}

/** Only for verifying the email: the code, a new code, and correcting the address (authRoutes.js). */
export function authenticateUnverified(req, res, next) {
  return checkToken(req, res, next, { allowUnverified: true });
}
