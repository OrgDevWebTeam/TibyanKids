// Keeps files in a private folder. A cloud store with the same four actions can replace it.
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

export function createLocalObjectStore(directory) {
  const pathOf = (key) => path.join(directory, key);

  return {
    // Only the server's own user may open the folder and the file (Linux). Never overwrites a file.
    async put(key, data) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await writeFile(pathOf(key), data, { flag: "wx", mode: 0o600 });
    },

    // The file, or null when it is not there
    async get(key) {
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

    // The name of every file and when it was saved. A folder that does not exist yet has none.
    async list() {
      let names;
      try {
        names = await readdir(directory);
      } catch (error) {
        if (error.code === "ENOENT") return [];
        throw error;
      }

      return Promise.all(
        names.map(async (key) => ({ key, savedAt: (await stat(pathOf(key))).mtime })),
      );
    },
  };
}
