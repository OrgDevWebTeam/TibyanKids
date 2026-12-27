// Keeps the videos of sessions encrypted (SEC-003), in a private folder of this server. A video can
// be a gigabyte, so it is never held in memory: it is encrypted piece by piece (AES-256-GCM, 1 MiB
// each, every piece with its own tag), and a piece can be decrypted on its own, so a player can
// jump to any minute (HTTP ranges).
//
// File: "TKV1", an 8-byte nonce, the piece size and the video's size, then the pieces, each its
// encrypted bytes followed by a 16-byte tag. A piece's IV is the nonce and its number; its
// additional data is the file's name, its number and whether it is the last, so pieces cannot be
// swapped, cut off or moved to another file.
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import path from "node:path";

const MAGIC = Buffer.from("TKV1");
const NONCE = 8;
const HEADER = MAGIC.length + NONCE + 4 + 8;
const TAG = 16;
const PIECE = 1024 * 1024;

// Exactly the names that save() makes. Anything else, such as "../.env", is refused.
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.video$/;

/** Refuses a file name that is not one of ours. */
function assertKey(key) {
  if (!KEY.test(key)) throw new Error("Invalid video key");
}

/** A different start value for each piece of the video. */
const ivOf = (nonce, index) => {
  const iv = Buffer.alloc(12);
  nonce.copy(iv, 0);
  iv.writeUInt32BE(index, NONCE);
  return iv;
};

/** Ties a piece to its video and its place in it. */
const aadOf = (key, index, last) => Buffer.from(`${key}:${index}:${last ? 1 : 0}`);

/** Keeps lesson videos locked, in pieces, in a folder. */
export function createSessionVideoStorage({ directory, hexKey }) {
  const secret = Buffer.from(hexKey, "hex");
  if (secret.length !== 32) throw new Error("The video encryption key must be 32 bytes");
  const pathOf = (key) => path.join(directory, key);

  return {
    /** Encrypts the video at `source` (a file) into a new file and gives back its name. */
    async save(source, size) {
      const key = `${randomUUID()}.video`;
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const input = await open(source, "r");
      // Only the server's own user may open it (Linux). Never overwrites a file.
      const output = await open(pathOf(key), "wx", 0o600);
      try {
        const nonce = randomBytes(NONCE);
        const header = Buffer.alloc(HEADER);
        MAGIC.copy(header, 0);
        nonce.copy(header, MAGIC.length);
        header.writeUInt32BE(PIECE, MAGIC.length + NONCE);
        header.writeBigUInt64BE(BigInt(size), MAGIC.length + NONCE + 4);
        await output.write(header);

        const pieces = Math.max(1, Math.ceil(size / PIECE));
        const plain = Buffer.alloc(PIECE);
        for (let index = 0; index < pieces; index += 1) {
          const length = Math.min(PIECE, size - index * PIECE);
          const { bytesRead } = await input.read(plain, 0, length, index * PIECE);
          if (bytesRead !== length) throw new Error("The upload is shorter than it says");
          const cipher = createCipheriv("aes-256-gcm", secret, ivOf(nonce, index), {
            authTagLength: TAG,
          });
          cipher.setAAD(aadOf(key, index, index === pieces - 1));
          const locked = Buffer.concat([cipher.update(plain.subarray(0, length)), cipher.final()]);
          await output.write(Buffer.concat([locked, cipher.getAuthTag()]));
        }
      } catch (error) {
        await output.close();
        await rm(pathOf(key), { force: true });
        throw error;
      } finally {
        await input.close();
      }
      await output.close();
      return key;
    },

    /**
     * The bytes from `start` to `end` (both included) of the video, piece by piece. Throws when a
     * piece was changed, or the key is wrong. Null when the file is not there.
     */
    async open(key) {
      assertKey(key);
      let file;
      try {
        file = await open(pathOf(key), "r");
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
      const header = Buffer.alloc(HEADER);
      await file.read(header, 0, HEADER, 0);
      if (!header.subarray(0, MAGIC.length).equals(MAGIC)) {
        await file.close();
        throw new Error("The video is damaged");
      }
      const nonce = header.subarray(MAGIC.length, MAGIC.length + NONCE);
      const pieceSize = header.readUInt32BE(MAGIC.length + NONCE);
      const size = Number(header.readBigUInt64BE(MAGIC.length + NONCE + 4));
      const pieces = Math.max(1, Math.ceil(size / pieceSize));

      async function piece(index) {
        const length = Math.min(pieceSize, size - index * pieceSize);
        const buffer = Buffer.alloc(length + TAG);
        await file.read(buffer, 0, length + TAG, HEADER + index * (pieceSize + TAG));
        const decipher = createDecipheriv("aes-256-gcm", secret, ivOf(nonce, index), {
          authTagLength: TAG,
        });
        decipher.setAAD(aadOf(key, index, index === pieces - 1));
        decipher.setAuthTag(buffer.subarray(length));
        return Buffer.concat([decipher.update(buffer.subarray(0, length)), decipher.final()]);
      }

      return {
        size,
        async *range(start, end) {
          for (let index = Math.floor(start / pieceSize); index * pieceSize <= end; index += 1) {
            const bytes = await piece(index);
            const from = Math.max(0, start - index * pieceSize);
            const to = Math.min(bytes.length, end - index * pieceSize + 1);
            yield bytes.subarray(from, to);
          }
        },
        close: () => file.close(),
      };
    },

    async remove(key) {
      assertKey(key);
      await rm(pathOf(key), { force: true });
    },
  };
}
