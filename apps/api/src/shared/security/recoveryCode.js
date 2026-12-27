// A keyed digest of an account at the moment its recovery opened, so the case can tell that the
// account changed since without keeping its email.
import { createHmac, timingSafeEqual } from "node:crypto";
import config from "../settings/env.js";

const key = createHmac("sha256", config.jwtSecret).update("account-recovery").digest();

/** The fingerprint of these values. */
export const recoveryDigest = (...parts) =>
  createHmac("sha256", key)
    .update(JSON.stringify(parts.map(String)))
    .digest("hex");

/** Whether two fingerprints are the same; takes the same time either way. */
export function sameDigest(a, b) {
  const left = Buffer.from(String(a ?? ""), "hex");
  const right = Buffer.from(String(b ?? ""), "hex");
  return left.length === 32 && left.length === right.length && timingSafeEqual(left, right);
}
