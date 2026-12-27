// Keeps files in a private folder. A cloud store with the same four actions can replace it.
import { createReadStream } from "node:fs";
import {
  copyFile,
  constants,
  mkdir,
  readdir,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";

/** Keeps files in a folder of this server. */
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

    // A big file (a planet video) is copied from disk, never read into memory
    async putFile(key, filePath) {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      await copyFile(filePath, pathOf(key), constants.COPYFILE_EXCL);
    },

    // Its size and a stream of the bytes from start to end (both included), or null when it is not
    // there. With no range, the whole file. range is { start, end } or { suffix } (the last bytes).
    async open(key, range) {
      let size;
      try {
        ({ size } = await stat(pathOf(key)));
      } catch (error) {
        if (error.code === "ENOENT") return null;
        throw error;
      }
      // "The last N bytes", or from start to end
      const start =
        range?.suffix === undefined ? (range?.start ?? 0) : Math.max(0, size - range.suffix);
      const end = Math.min(range?.end ?? size - 1, size - 1);
      // A range past the end has no bytes to send
      if (start > end) return { size, start, end, stream: null };
      return { size, start, end, stream: createReadStream(pathOf(key), { start, end }) };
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
