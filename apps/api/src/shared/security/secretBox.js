// Keeps a secret an admin entered (a PayPal secret, an email key) encrypted in the database. The key
// comes from JWT_SECRET, so after a new JWT_SECRET each secret has to be entered again.
import { hkdfSync } from "node:crypto";
import config from "../settings/env.js";
import { createAudioCipher } from "../storage/audioCipher.js";

/** @param label what the secret is: each has a key of its own, so one never opens another */
export function secretBox(label) {
  const cipher = createAudioCipher(
    Buffer.from(hkdfSync("sha256", config.jwtSecret, "", label, 32)).toString("hex"),
  );
  let told = false;
  return {
    lock: (secret) => cipher.encrypt(Buffer.from(secret, "utf8"), label).toString("base64"),
    /** The secret, or null without one or when it cannot be read. */
    unlock(locked) {
      if (!locked) return null;
      try {
        return cipher.decrypt(Buffer.from(locked, "base64"), label).toString("utf8");
      } catch {
        if (!told) console.error(`The saved ${label} cannot be read: enter it again in Settings`);
        told = true;
        return null;
      }
    },
  };
}
