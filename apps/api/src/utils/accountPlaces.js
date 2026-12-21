// Where an account is used from: only the country and the time zone, never the address
// (docs/contracts/admin-support-flags.md, "Shared login"). Two people who share a login in two
// countries are seen here, and so is a family that travels: it is a sign to look at, not a proof.
import { isTimeZone, offsetAt } from "../summaries/days.js";
import { countryOf } from "./ipCountry.js";

// Only the last day is compared and kept
export const PLACES_KEPT_MS = 24 * 60 * 60 * 1000;

const zoneOf = (value) =>
  /^[A-Za-z0-9_+\-/]{1,64}$/.test(value ?? "") && isTimeZone(value) ? value : null;

/** The country of the request's address, and the time zone the browser says it is in. */
export const placeOf = (req) => ({
  country: countryOf(req.ip),
  timeZone: zoneOf(req.get("X-Time-Zone")),
});

export const samePlace = (a, b) =>
  (a.country ?? null) === (b.country ?? null) && (a.timeZone ?? null) === (b.timeZone ?? null);

/**
 * True for another country, or another time on the clock. Two names for the same time (Asia/Amman and
 * Asia/Riyadh) are not another time zone, and what is not known is not different.
 */
export function isElsewhere(a, b, now) {
  if (a.country && b.country && a.country !== b.country) return true;
  return Boolean(
    a.timeZone && b.timeZone && offsetAt(now, a.timeZone) !== offsetAt(now, b.timeZone),
  );
}
