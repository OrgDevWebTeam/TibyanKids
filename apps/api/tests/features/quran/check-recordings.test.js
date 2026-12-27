import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { checkRecordings } from "../../../scripts/check-recordings.js";
import AudioRecording from "../../../src/features/quran/models/AudioRecording.js";
import TeacherMessage from "../../../src/features/teaching/models/TeacherMessage.js";
import { createAudioCipher } from "../../../src/shared/storage/audioCipher.js";
import { createAudioStorage } from "../../../src/shared/storage/audioStorage.js";
import { createLocalObjectStore } from "../../../src/shared/storage/localObjectStore.js";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../../helpers/db.js";

describe("checking recordings after a restore (NFR-BACKUP001)", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;
  let folder;
  let store;
  let storage;

  before(async () => {
    await connectTestDb();
    folder = await mkdtemp(path.join(tmpdir(), "recordings-"));
    store = createLocalObjectStore(folder);
    storage = createAudioStorage({
      store,
      cipher: createAudioCipher(randomBytes(32).toString("hex")),
    });
  });
  after(async () => {
    await disconnectTestDb();
    await rm(folder, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await clearTestDb();
    await rm(folder, { recursive: true, force: true });
  });

  // A file and its record. Written directly, because no child or attempt is needed here.
  const record = async ({ days = 30, key } = {}) => {
    const storageKey = key ?? (await storage.save(Buffer.from("voice")));
    await AudioRecording.collection.insertOne({
      childId: new mongoose.Types.ObjectId(),
      attemptId: new mongoose.Types.ObjectId(),
      storageKey,
      expiresAt: new Date(Date.now() + days * DAY_MS),
    });
    return storageKey;
  };

  it("counts each kind of recording", async () => {
    await record();
    await record({ days: -1 });
    await record({ key: `${randomUUID()}.bin` });
    const changed = await record();
    await writeFile(path.join(folder, changed), "changed");
    await storage.save(Buffer.from("voice"));

    assert.deepEqual(await checkRecordings(storage), {
      records: 4,
      readable: 2,
      missingFile: 1,
      unreadable: 1,
      expired: 1,
      filesWithoutRecord: 1,
    });
  });

  it("counts the voice messages too", async () => {
    const storageKey = await storage.save(Buffer.from("voice"));
    await TeacherMessage.collection.insertOne({
      voice: { storageKey, expiresAt: new Date(Date.now() + DAY_MS) },
    });
    await TeacherMessage.collection.insertOne({ text: "no voice" });
    const counts = await checkRecordings(storage);
    assert.deepEqual([counts.records, counts.readable, counts.filesWithoutRecord], [1, 1, 0]);
  });

  it("cannot unlock anything with another key", async () => {
    await record();
    const otherKey = createAudioStorage({
      store,
      cipher: createAudioCipher(randomBytes(32).toString("hex")),
    });

    const counts = await checkRecordings(otherKey);
    assert.equal(counts.readable, 0);
    assert.equal(counts.unreadable, 1);
  });

  it("changes nothing", async () => {
    const key = await record({ days: -1 });
    await storage.save(Buffer.from("voice"));

    await checkRecordings(storage);
    assert.equal(await AudioRecording.countDocuments(), 1);
    assert.equal((await storage.list()).length, 2);
    assert.deepEqual(await storage.read(key), Buffer.from("voice"));
  });

  it("gives counts only, never file names", async () => {
    const key = await record();

    assert.equal(JSON.stringify(await checkRecordings(storage)).includes(key), false);
  });
});
