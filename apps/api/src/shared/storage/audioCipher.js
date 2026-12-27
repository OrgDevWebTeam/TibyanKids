// Locks (encrypts) and unlocks (decrypts) recordings, so a stolen file cannot be played (SEC-003)
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const TAG_LENGTH = 16;

/** Locks and unlocks recordings with the server's key. */
export function createAudioCipher(hexKey) {
  const secret = Buffer.from(hexKey, "hex");
  if (secret.length !== 32) throw new Error("The audio encryption key must be 32 bytes");

  return {
    // `label` is the name of the file. It must be the same when unlocking.
    encrypt(audio, label) {
      const iv = randomBytes(IV_LENGTH);
      const cipher = createCipheriv(ALGORITHM, secret, iv, { authTagLength: TAG_LENGTH });
      cipher.setAAD(Buffer.from(label));

      const locked = Buffer.concat([cipher.update(audio), cipher.final()]);
      return Buffer.concat([iv, cipher.getAuthTag(), locked]);
    },

    // Throws when the file was changed, or when the key or the label is wrong
    decrypt(file, label) {
      if (file.length < IV_LENGTH + TAG_LENGTH) throw new Error("The recording is damaged");

      const iv = file.subarray(0, IV_LENGTH);
      const tag = file.subarray(IV_LENGTH, IV_LENGTH + TAG_LENGTH);
      const locked = file.subarray(IV_LENGTH + TAG_LENGTH);

      const decipher = createDecipheriv(ALGORITHM, secret, iv, { authTagLength: TAG_LENGTH });
      decipher.setAAD(Buffer.from(label));
      decipher.setAuthTag(tag);
      return Buffer.concat([decipher.update(locked), decipher.final()]);
    },
  };
}
