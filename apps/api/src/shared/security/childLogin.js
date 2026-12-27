// The one-time code behind the QR that signs a child in on their own device
import { createHash, randomBytes } from "node:crypto";
import { secretBox } from "./secretBox.js";

export const CHILD_LOGIN_MINUTES = 60;

// A plain hash is enough: the code is 32 random bytes, so it cannot be found by trying
export const hashLoginCode = (code) => createHash("sha256").update(String(code)).digest("hex");

const box = secretBox("child login code");

/** The code a child has now, or null when it was used, its hour is over, or it cannot be read. */
export function codeNow({ loginCodeHash, loginCodeSealed, loginCodeExpiresAt }, now = new Date()) {
  if (!loginCodeHash || !(loginCodeExpiresAt > now)) return null;
  const code = box.unlock(loginCodeSealed);
  return code && hashLoginCode(code) === loginCodeHash ? code : null;
}

/** What is taken off the child when a code ends. */
export const NO_LOGIN_CODE = { loginCodeHash: "", loginCodeSealed: "", loginCodeExpiresAt: "" };

/** A new code. Only `fields` is stored on the child: its hash, and the code encrypted. */
export function createLoginCode(now = new Date()) {
  const code = randomBytes(32).toString("base64url");
  return {
    code,
    fields: {
      loginCodeHash: hashLoginCode(code),
      loginCodeSealed: box.lock(code),
      loginCodeExpiresAt: new Date(now.getTime() + CHILD_LOGIN_MINUTES * 60 * 1000),
    },
  };
}
