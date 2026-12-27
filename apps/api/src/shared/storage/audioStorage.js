// Saves, reads and deletes recordings. They are always encrypted before they are stored (SEC-003).
import { randomUUID } from "node:crypto";

// Exactly the names that save() makes. Anything else, such as "../.env", is refused.
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.bin$/;

/** Refuses a file name that is not one of ours. */
function assertKey(key) {
  if (!KEY.test(key)) throw new Error("Invalid audio key");
}

// `store` keeps the files, `cipher` locks and unlocks them
export function createAudioStorage({ store, cipher }) {
  return {
    // Encrypts the recording, stores it under a new random name and returns that name
    async save(audio) {
      const key = `${randomUUID()}.bin`;
      await store.put(key, cipher.encrypt(audio, key));
      return key;
    },

    // The recording, or null when there is none. Throws when the file was changed.
    async read(key) {
      assertKey(key);
      const file = await store.get(key);
      return file ? cipher.decrypt(file, key) : null;
    },

    async remove(key) {
      assertKey(key);
      await store.remove(key);
    },

    // The recordings in the store. Other files are left out, so they are never touched.
    async list() {
      const files = await store.list();
      return files.filter(({ key }) => KEY.test(key));
    },
  };
}
