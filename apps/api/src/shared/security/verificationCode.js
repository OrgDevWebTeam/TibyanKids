// The 4-digit code a parent types to verify their email (FR-AUTH-001)
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import config from "../settings/env.js";

export const CODE_LIFETIME_MINUTES = 10;
export const MAX_CODE_ATTEMPTS = 5;

// A 4-digit code has only 10,000 values, so a plain hash could be reversed by trying them all.
// The hash needs a secret key instead. The key is made from JWT_SECRET with a label of its own,
// so it never equals a key used for anything else and no new setting is needed.
const key = createHmac("sha256", config.jwtSecret).update("email-verification-code").digest();

/** The keyed hash of a code. The user id is part of it, so two users never share a hash. */
export function hashCode(userId, code) {
  return createHmac("sha256", key).update(`${userId}:${code}`).digest("hex");
}

/** True when `code` is the one behind `storedHash`. Takes the same time whatever the code. */
export function codeMatches(userId, code, storedHash) {
  const expected = Buffer.from(hashCode(userId, code), "hex");
  const stored = Buffer.from(String(storedHash ?? ""), "hex");
  return stored.length === expected.length && timingSafeEqual(stored, expected);
}

/**
 * Makes a new code for a user. Only `fields` is stored (the hash, the expiry and the attempts
 * set back to 0); the code itself goes in the email only.
 */
export function createVerificationCode(userId) {
  const code = String(randomInt(0, 10000)).padStart(4, "0");
  return {
    code,
    fields: {
      verificationCodeHash: hashCode(userId, code),
      verificationCodeExpiresAt: new Date(Date.now() + CODE_LIFETIME_MINUTES * 60 * 1000),
      verificationAttempts: 0,
    },
  };
}
