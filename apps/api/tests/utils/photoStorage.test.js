import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createPhotoStorage } from "../../src/utils/photoStorage.js";

describe("photo storage", () => {
  let folder;
  let storage;

  before(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "photos-"));
    storage = createPhotoStorage(path.join(folder, "uploads"));
  });
  after(() => rm(folder, { recursive: true, force: true }));

  it("saves, reads and removes a picture", async () => {
    const key = await storage.save(Buffer.from("picture"));

    assert.deepEqual(await storage.read(key), Buffer.from("picture"));
    await storage.remove(key);
    assert.equal(await storage.read(key), null);
    await storage.remove(key);
  });

  it("gives every picture its own name", async () => {
    const first = await storage.save(Buffer.from("a"));
    const second = await storage.save(Buffer.from("a"));

    assert.notEqual(first, second);
  });

  it("refuses a name that it did not make", async () => {
    for (const key of ["../.env", "photo.webp", "", undefined]) {
      await assert.rejects(storage.read(key), /Invalid photo key/);
      await assert.rejects(storage.remove(key), /Invalid photo key/);
    }
  });
});
