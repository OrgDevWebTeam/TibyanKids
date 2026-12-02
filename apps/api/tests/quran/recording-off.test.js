import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import { startTestApp, stopTestApp, api } from "../helpers/api.js";

describe("when no retention time is set (SEC-006)", () => {
  let folder;

  before(async () => {
    // Set before the app starts. The retention time is left out: recordings are not kept.
    folder = await mkdtemp(path.join(tmpdir(), "recordings-"));
    process.env.AUDIO_DIR = folder;
    await startTestApp();
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  it("keeps and plays no recording", async () => {
    const { keepRecording } = await import("../../src/utils/childRecordings.js");
    const { default: AudioRecording } = await import("../../src/Models/AudioRecording.js");

    await keepRecording({}, { buffer: Buffer.from("voice") });
    assert.equal(await AudioRecording.countDocuments(), 0);
    assert.deepEqual(await readdir(folder), []);
    assert.equal((await api("/recordings?token=abc")).status, 404);
  });

  it("still deletes expired recordings from before", async () => {
    const { cleanUpRecordings } = await import("../../src/utils/recordingRemoval.js");
    const { default: AudioRecording } = await import("../../src/Models/AudioRecording.js");
    const storageKey = `${randomUUID()}.bin`;
    await writeFile(path.join(folder, storageKey), "locked");
    await AudioRecording.collection.insertOne({ storageKey, expiresAt: new Date(0) });

    await cleanUpRecordings();
    assert.deepEqual(await readdir(folder), []);
    assert.equal(await AudioRecording.countDocuments(), 0);
  });
});
