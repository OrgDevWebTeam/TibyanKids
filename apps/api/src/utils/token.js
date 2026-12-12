import jwt from "jsonwebtoken";
import config from "../config/env.js";

// The token carries the user's tokenVersion, so authenticate can refuse it after a password change
export function signToken(user) {
  return jwt.sign({ userId: user._id, tokenVersion: user.tokenVersion ?? 0 }, config.jwtSecret, {
    algorithm: "HS256",
    expiresIn: config.jwtExpiresIn,
  });
}
