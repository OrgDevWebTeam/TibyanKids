// Codes for administrator-assisted recovery. They have their own key, case and destination, so a
// sign-in, email verification or password reset code can never be used here, nor the reverse.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import config from "../config/env.js";

const key = createHmac("sha256", config.jwtSecret).update("account-recovery").digest();

export const recoveryDigest = (...parts) =>
  createHmac("sha256", key)
    .update(JSON.stringify(parts.map(String)))
    .digest("hex");

export const newRecoveryCode = (digits) => String(randomInt(0, 10 ** digits)).padStart(digits, "0");

export function sameDigest(a, b) {
  const left = Buffer.from(String(a ?? ""), "hex");
  const right = Buffer.from(String(b ?? ""), "hex");
  return left.length === 32 && left.length === right.length && timingSafeEqual(left, right);
}
