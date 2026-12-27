import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import config from "../settings/env.js";
import { settings } from "../settings/platformSettings.js";

// The token carries the user's tokenVersion, so authenticate can refuse it after a password change
export function signToken(user) {
  return jwt.sign({ userId: user._id, tokenVersion: user.tokenVersion ?? 0 }, config.jwtSecret, {
    algorithm: "HS256",
    expiresIn: config.jwtExpiresIn,
    // Distinguish administrator logins issued within the same second.
    ...(user.role === "platform_admin" ? { jwtid: randomUUID() } : {}),
  });
}

/**
 * The login of a child (src/features/children/controllers/childLoginController.js). It hangs on the parent's account:
 * it ends with a new parent password, and when the parent signs the child out.
 */
export function signChildToken(parent, child) {
  const token = jwt.sign(
    {
      userId: parent._id,
      tokenVersion: parent.tokenVersion ?? 0,
      childId: child._id,
      childVersion: child.loginVersion ?? 0,
    },
    config.jwtSecret,
    { algorithm: "HS256", expiresIn: settings.childSessionMinutes * 60 },
  );
  return { token, expiresAt: new Date(jwt.decode(token).exp * 1000) };
}
