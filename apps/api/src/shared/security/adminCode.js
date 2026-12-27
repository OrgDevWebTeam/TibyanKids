// The 6-digit codes an admin gets by email (docs/contracts/admin-two-step.md).
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import config from "../settings/env.js";
import AdminCode from "../../features/admin/models/AdminCode.js";

export const ADMIN_CODE_MINUTES = 10;
const MAX_ADMIN_CODE_ATTEMPTS = 5;
// Codes one account can get in 15 minutes. With the attempts: 25 guesses out of a million
const MAX_ADMIN_CODES = 5;
const CHALLENGE_MINUTES = 30;
const WINDOW_MINUTES = 15;
const MINUTE_MS = 60 * 1000;

// A key of its own, for the reason given in verificationCode.js
const key = createHmac("sha256", config.jwtSecret).update("admin-two-step-code").digest();
/** The code as it is saved. */
const hashCode = (id, code) => createHmac("sha256", key).update(`${id}:${code}`).digest("hex");
/** The fingerprint of a text. */
const digest = (value) => createHash("sha256").update(value).digest("hex");
/** Some minutes later. */
const later = (now, minutes) => new Date(now.getTime() + minutes * MINUTE_MS);

/** Which record holds this person's code. */
const idOf = (purpose, userId) => `${purpose}:${userId}`;

/** The filter for someone who may get another code. */
const underLimit = (now) => ({
  $or: [
    { [`sentAt.${MAX_ADMIN_CODES - 1}`]: { $exists: false } },
    { "sentAt.0": { $lte: later(now, -WINDOW_MINUTES) } },
  ],
});

/** A new six-digit code, and what is saved of it. */
function freshCode(id, now) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  return {
    code,
    fields: {
      codeHash: hashCode(id, code),
      codeUntil: later(now, ADMIN_CODE_MINUTES),
      attempts: 0,
      expiresAt: later(now, 60),
    },
    push: { sentAt: { $each: [now], $slice: -MAX_ADMIN_CODES } },
  };
}

/** A new code for this account, or null when too many were asked for. */
export async function createAdminCode(purpose, user, now = new Date()) {
  // The limit is part of the step that saves, so requests at the same moment cannot pass it together
  const _id = idOf(purpose, user._id);
  const { code, fields, push } = freshCode(_id, now);
  const challenge = randomBytes(32).toString("hex");
  try {
    await AdminCode.updateOne(
      { _id, ...underLimit(now) },
      {
        $set: {
          ...fields,
          userId: user._id,
          email: user.email,
          tokenVersion: user.tokenVersion ?? 0,
          challengeHash: digest(challenge),
          challengeUntil: later(now, CHALLENGE_MINUTES),
        },
        $push: push,
      },
      { upsert: true },
    );
  } catch (error) {
    // There is one already, and it is over the limit
    if (error.code === 11000) return null;
    throw error;
  }
  return { code, challenge };
}

/** Another code for a sign-in that is under way. "expired", "limited", or the code and its account. */
export async function renewAdminCode(challenge, now = new Date()) {
  const mine = { challengeHash: digest(challenge), challengeUntil: { $gt: now } };
  const found = await AdminCode.findOne(mine).lean();
  if (!found) return "expired";
  const { code, fields, push } = freshCode(found._id, now);
  const saved = await AdminCode.findOneAndUpdate(
    { _id: found._id, ...mine, ...underLimit(now) },
    { $set: fields, $push: push },
    { returnDocument: "after" },
  ).lean();
  return saved ? { code, saved } : "limited";
}

/** Checks a code and uses it up; each try is counted before the code is compared. */
export async function useAdminCode({ challenge, purpose, userId }, code, now = new Date()) {
  const tried = await AdminCode.findOneAndUpdate(
    {
      ...(challenge
        ? { challengeHash: digest(challenge), challengeUntil: { $gt: now } }
        : { _id: idOf(purpose, userId) }),
      codeUntil: { $gt: now },
      attempts: { $lt: MAX_ADMIN_CODE_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  ).lean();
  if (!tried) return { ok: false, saved: null, left: 0 };
  const expected = Buffer.from(hashCode(tried._id, code), "hex");
  const stored = Buffer.from(tried.codeHash, "hex");
  const right = stored.length === expected.length && timingSafeEqual(stored, expected);
  // Used once: of two right answers at the same moment, only one finds it. It stays, without a way
  // to use it, so the limit on codes still counts
  const { modifiedCount } = right
    ? await AdminCode.updateOne(
        { _id: tried._id, codeHash: tried.codeHash, codeUntil: { $gt: now } },
        { $set: { codeUntil: new Date(0), challengeUntil: new Date(0) } },
      )
    : { modifiedCount: 0 };
  return {
    ok: modifiedCount === 1,
    saved: tried,
    left: MAX_ADMIN_CODE_ATTEMPTS - tried.attempts,
  };
}
