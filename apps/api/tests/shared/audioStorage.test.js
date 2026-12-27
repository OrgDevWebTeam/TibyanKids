import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { copyFile, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createAudioCipher } from "../../src/shared/storage/audioCipher.js";
import { createAudioStorage } from "../../src/shared/storage/audioStorage.js";
import { createLocalObjectStore } from "../../src/shared/storage/localObjectStore.js";

describe("audio storage (SEC-003)", () => {
  const audio = Buffer.from("a child's voice");
  let parent;
  let folder;
  let store;
  let storage;

  before(async () => {
    parent = await mkdtemp(path.join(tmpdir(), "audio-"));
    folder = path.join(parent, "private-audio");
    store = createLocalObjectStore(folder);
    const cipher = createAudioCipher(randomBytes(32).toString("hex"));
    storage = createAudioStorage({ store, cipher });
  });
  after(() => rm(parent, { recursive: true, force: true }));

  it("saves, reads and deletes a recording", async () => {
    const key = await storage.save(audio);

    assert.deepEqual(await storage.read(key), audio);
    await storage.remove(key);
    assert.equal(await storage.read(key), null);
    assert.equal((await readdir(folder)).includes(key), false);
    await storage.remove(key);
  });

  it("never writes the recording itself to disk", async () => {
    const key = await storage.save(audio);

    const onDisk = await readFile(path.join(folder, key));
    assert.equal(onDisk.includes(audio), false);
  });

  it("gives every recording its own name", async () => {
    assert.notEqual(await storage.save(audio), await storage.save(audio));
  });

  it("refuses a recording that was swapped with another", async () => {
    const first = await storage.save(audio);
    const second = await storage.save(Buffer.from("another voice"));
    await copyFile(path.join(folder, second), path.join(folder, first));

    await assert.rejects(storage.read(first));
  });

  it("refuses a name that it did not make", async () => {
    for (const key of ["../.env", "voice.bin", "", undefined]) {
      await assert.rejects(storage.read(key), /Invalid audio key/);
      await assert.rejects(storage.remove(key), /Invalid audio key/);
    }
  });

  it("never overwrites a file", async () => {
    await store.put("same.bin", audio);

    await assert.rejects(store.put("same.bin", audio), { code: "EEXIST" });
  });
});
