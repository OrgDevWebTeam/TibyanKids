// Checks the ID token that Google's button gives the web app. Google signs it, so nothing in it is
// trusted before the signature, the audience (our client id), the issuer and the expiry are checked.
// https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
import { createPublicKey } from "node:crypto";
import jwt from "jsonwebtoken";

const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
const TIMEOUT_MS = 5000;
const DEFAULT_KEYS_MS = 60 * 60 * 1000;
// A token can name any key, so an unknown one must not make the API call Google every time
const MIN_REFRESH_MS = 60 * 1000;

/** Google's keys could not be read: nothing is wrong with the token, and it can be tried again. */
export class GoogleUnavailableError extends Error {}

/** There is no client id, so Google sign-in is off. */
export class GoogleOffError extends Error {}

async function fetchGoogleKeys() {
  const res = await fetch(KEYS_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`status ${res.status}`);
  const maxAge = /max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1];
  const { keys } = await res.json();
  return { keys, maxAgeMs: maxAge ? Number(maxAge) * 1000 : DEFAULT_KEYS_MS };
}

/**
 * @param settings `clientId` is ours at Google. Tests replace `fetchKeys`.
 * @returns a function that gives the Google account behind a token, or null when the token is not good
 */
export function createGoogleVerifier({ clientId, fetchKeys = fetchGoogleKeys }) {
  let keys = new Map();
  let fetchedAt = -Infinity;
  let expiresAt = -Infinity;

  async function keyFor(kid) {
    const now = Date.now();
    const known = keys.get(kid);
    if (known && now < expiresAt) return known;
    if (now >= expiresAt || now - fetchedAt >= MIN_REFRESH_MS) {
      try {
        const fresh = await fetchKeys();
        keys = new Map(fresh.keys.map((key) => [key.kid, createPublicKey({ key, format: "jwk" })]));
        fetchedAt = now;
        expiresAt = now + fresh.maxAgeMs;
      } catch (error) {
        throw new GoogleUnavailableError(`Google's keys could not be read: ${error.message}`);
      }
    }
    return keys.get(kid);
  }

  return async function verifyGoogleToken(token) {
    const kid = jwt.decode(token, { complete: true })?.header?.kid;
    const key = typeof kid === "string" ? await keyFor(kid) : undefined;
    if (!key) return null;

    let claims;
    try {
      claims = jwt.verify(token, key, {
        algorithms: ["RS256"],
        audience: clientId,
        issuer: ISSUERS,
        clockTolerance: 30,
      });
    } catch {
      return null;
    }
    if (
      !claims.sub ||
      !claims.exp ||
      !claims.iat ||
      !claims.email ||
      claims.email_verified !== true
    )
      return null;

    const email = String(claims.email).trim().toLowerCase();
    return {
      googleId: String(claims.sub),
      email,
      issuedAt: new Date(claims.iat * 1000),
      name: typeof claims.name === "string" ? claims.name.trim() : "",
      // Google runs this mailbox now (Gmail, or a Google Workspace domain). Any other address was
      // only checked once, when the Google account was made, and may belong to someone else today.
      ownsEmail: email.endsWith("@gmail.com") || Boolean(claims.hd),
    };
  };
}
