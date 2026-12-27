// The 6-digit code that proves a signed-in parent owns the new email they asked for.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import config from "../settings/env.js";

export const EMAIL_CHANGE_MINUTES = 15;
export const MAX_EMAIL_CHANGE_ATTEMPTS = 5;

// A key of its own, for the reason given in verificationCode.js
const key = createHmac("sha256", config.jwtSecret).update("email-change-code").digest();

// The address is part of it: a code proves the address it was sent to, and no other
const hashCode = (userId, email, code) =>
  createHmac("sha256", key).update(`${userId}:${email}:${code}`).digest("hex");

/** Whether the code is right; takes the same time either way. */
export function emailChangeCodeMatches(userId, email, code, storedHash) {
  const expected = Buffer.from(hashCode(userId, email, code), "hex");
  const stored = Buffer.from(String(storedHash ?? ""), "hex");
  return stored.length === expected.length && timingSafeEqual(stored, expected);
}

/** A new code for this address. Only `fields` is stored; the code itself goes in the email only. */
export function createEmailChangeCode(userId, email) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return {
    code,
    fields: {
      emailChangeTo: email,
      emailChangeHash: hashCode(userId, email, code),
      emailChangeExpiresAt: new Date(Date.now() + EMAIL_CHANGE_MINUTES * 60 * 1000),
      emailChangeAttempts: 0,
    },
  };
}
