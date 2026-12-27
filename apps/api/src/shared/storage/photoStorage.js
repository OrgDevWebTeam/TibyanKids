// Saves, reads and deletes the profile pictures. Only names made here are accepted.
import { randomUUID } from "node:crypto";

// Exactly the names that save() makes: .bin for an encrypted picture, .webp for a plain one.
// Anything else, such as "../.env", is refused.
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(webp|bin)$/;

function assertKey(key) {
  if (!KEY.test(key)) throw new Error("Invalid photo key");
}

// `store` keeps the files. With a `cipher` every new picture is encrypted before it is stored; the
// plain ones from before it was set can still be read.
export function createPhotoStorage({ store, cipher = null }) {
  return {
    // Saves the picture under a new random name and returns that name
    async save(data) {
      const key = `${randomUUID()}.${cipher ? "bin" : "webp"}`;
      await store.put(key, cipher ? cipher.encrypt(data, key) : data);
      return key;
    },

    // The picture, or null when the file is not there. Throws when an encrypted one was changed.
    async read(key) {
      assertKey(key);
      const file = await store.get(key);
      if (!file || key.endsWith(".webp")) return file;
      if (!cipher) throw new Error("PHOTO_ENCRYPTION_KEY is needed to read this picture");
      return cipher.decrypt(file, key);
    },

    // Deleting a file that is already gone is not an error
    async remove(key) {
      assertKey(key);
      await store.remove(key);
    },
  };
}
