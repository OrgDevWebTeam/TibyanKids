// The 6-digit code that sets a new password when the old one is forgotten (FR-AUTH-002). It gives
// the whole account, and it can be tried without a login, so it is longer than the email code.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import config from "../settings/env.js";

export const RESET_CODE_MINUTES = 15;
// A new staff member did not ask for their code, so it waits for them. It still has only 5 tries.
export const INVITE_CODE_HOURS = 24;
export const MAX_RESET_ATTEMPTS = 5;
// Codes one account can ask for in an hour. With the attempts: 25 guesses an hour out of a million
export const MAX_RESET_CODES = 5;

// A key of its own, for the reason given in verificationCode.js
const key = createHmac("sha256", config.jwtSecret).update("password-reset-code").digest();

/** The code as it is saved. */
const hashCode = (userId, code) =>
  createHmac("sha256", key).update(`${userId}:${code}`).digest("hex");

/** Whether the code is right; takes the same time either way. */
export function resetCodeMatches(userId, code, storedHash) {
  const expected = Buffer.from(hashCode(userId, code), "hex");
  const stored = Buffer.from(String(storedHash ?? ""), "hex");
  return stored.length === expected.length && timingSafeEqual(stored, expected);
}

/** A new code for this user. Only its hash is stored; the code itself goes in the email only. */
export function createResetCode(userId) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return { code, hash: hashCode(userId, code) };
}
