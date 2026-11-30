// Reads and writes the picture files. The only file that knows where they are kept.
import { randomUUID } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// Exactly the names that save() makes. Anything else, such as "../.env", is refused.
const KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

export function createPhotoStorage(directory) {
  const pathOf = (key) => {
    if (!KEY.test(key)) throw new Error("Invalid photo key");
    return path.join(directory, key);
  };

  return {
    // Saves the picture under a new random name and returns that name
    async save(data) {
      const key = `${randomUUID()}.webp`;
      await mkdir(directory, { recursive: true });
      await writeFile(pathOf(key), data);
      return key;
    },

    // The picture, or null when the file is not there
    async read(key) {
      try {
        return await readFile(pathOf(key));
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    },

    // Deleting a file that is already gone is not an error
    async remove(key) {
      await rm(pathOf(key), { force: true });
    },
  };
}
