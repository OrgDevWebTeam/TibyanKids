// The link in every news email and every offer that stops them without signing in. It says whose it is
// and what it stops, and is signed, so nobody can stop them for someone else. It never runs out.
import { createHmac, timingSafeEqual } from "node:crypto";
import config from "../../../shared/settings/env.js";

/** A key of its own for each use. */
const keyOf = (use) => createHmac("sha256", config.jwtSecret).update(use).digest();
const KEYS = { news: keyOf("stop-product-news"), offer: keyOf("stop-offers") };
/** The signature of a link that stops one kind of email. */
const sign = (userId, kind) => createHmac("sha256", KEYS[kind]).update(userId).digest("base64url");

/** `kind`: "offer" stops offers, anything else product news. */
export const stopToken = (userId, kind = "news") =>
  kind === "offer"
    ? `offers.${userId}.${sign(String(userId), "offer")}`
    : `${userId}.${sign(String(userId), "news")}`;

/** @returns the account's id and what to stop, "news" or "offer", or null when the token is not ours */
export function readStopToken(token) {
  const [, offers, userId, signature] =
    /^(offers\.)?([0-9a-f]{24})\.([\w-]{43})$/.exec(token) ?? [];
  if (!userId) return null;
  const kind = offers ? "offer" : "news";
  return timingSafeEqual(Buffer.from(signature), Buffer.from(sign(userId, kind)))
    ? { userId, kind }
    : null;
}
