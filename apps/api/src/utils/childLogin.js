// The one-time code behind the QR that signs a child in on their own device
import { createHash, randomBytes } from "node:crypto";

export const CHILD_LOGIN_MINUTES = 60;

// A plain hash is enough: the code is 32 random bytes, so it cannot be found by trying
export const hashLoginCode = (code) => createHash("sha256").update(String(code)).digest("hex");

/** A new code. Only `fields` is stored on the child; the code itself is only in the QR. */
export function createLoginCode(now = new Date()) {
  const code = randomBytes(32).toString("base64url");
  return {
    code,
    fields: {
      loginCodeHash: hashLoginCode(code),
      loginCodeExpiresAt: new Date(now.getTime() + CHILD_LOGIN_MINUTES * 60 * 1000),
    },
  };
}
