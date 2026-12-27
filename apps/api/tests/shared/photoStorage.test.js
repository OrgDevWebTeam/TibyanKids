import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { copyFile, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createAudioCipher } from "../../src/shared/storage/audioCipher.js";
import { createLocalObjectStore } from "../../src/shared/storage/localObjectStore.js";
import { createPhotoStorage } from "../../src/shared/storage/photoStorage.js";

describe("photo storage", () => {
  let folder;
  let store;
  let storage;
  const cipher = createAudioCipher(randomBytes(32).toString("hex"));

  before(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "photos-"));
    store = createLocalObjectStore(path.join(folder, "uploads"));
    storage = createPhotoStorage({ store });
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

  it("never stores the picture itself when there is a key", async () => {
    const locked = createPhotoStorage({ store, cipher });
    const key = await locked.save(Buffer.from("picture"));

    const onDisk = await readFile(path.join(folder, "uploads", key));
    assert.equal(onDisk.includes("picture"), false);
    assert.deepEqual(await locked.read(key), Buffer.from("picture"));
    await assert.rejects(storage.read(key), /PHOTO_ENCRYPTION_KEY/);
  });

  it("refuses an encrypted picture that was swapped with another child's", async () => {
    const locked = createPhotoStorage({ store, cipher });
    const [first, second] = [
      await locked.save(Buffer.from("a")),
      await locked.save(Buffer.from("b")),
    ];
    await copyFile(path.join(folder, "uploads", second), path.join(folder, "uploads", first));
    await assert.rejects(locked.read(first));
  });

  it("still reads the pictures from before the key was set", async () => {
    const key = await storage.save(Buffer.from("older"));
    const locked = createPhotoStorage({ store, cipher });
    assert.deepEqual(await locked.read(key), Buffer.from("older"));
    await locked.remove(key);
    assert.equal(await locked.read(key), null);
  });
});
