import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";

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
    const { keepRecording } = await import("../../../src/shared/storage/childRecordings.js");
    const { default: AudioRecording } =
      await import("../../../src/features/quran/models/AudioRecording.js");

    await keepRecording({}, { buffer: Buffer.from("voice") });
    assert.equal(await AudioRecording.countDocuments(), 0);
    assert.deepEqual(await readdir(folder), []);
    assert.equal((await api("/recordings?token=abc")).status, 404);
  });

  it("still deletes expired recordings from before", async () => {
    const { cleanUpRecordings } = await import("../../../src/shared/storage/recordingRemoval.js");
    const { default: AudioRecording } =
      await import("../../../src/features/quran/models/AudioRecording.js");
    const storageKey = `${randomUUID()}.bin`;
    await writeFile(path.join(folder, storageKey), "locked");
    await AudioRecording.collection.insertOne({ storageKey, expiresAt: new Date(0) });

    await cleanUpRecordings();
    assert.deepEqual(await readdir(folder), []);
    assert.equal(await AudioRecording.countDocuments(), 0);
  });

  it("refuses a voice message, and still takes a text (FE-08)", async () => {
    const parent = await registerParent();
    const child = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    const teacher = await makeStaff("teacher");
    await api("/admin/teacher-assignments", {
      method: "POST",
      token: (await makeStaff("platform_admin")).token,
      body: { teacherId: teacher.id, childId: child.id },
    });

    const url = `/teacher/children/${child.id}/messages`;
    const form = new FormData();
    form.append("audio", new Blob([Buffer.from("OggS and the rest")]), "voice.ogg");
    const headers = { authorization: `Bearer ${teacher.token}` };
    const voice = await fetch(apiUrl(url), { method: "POST", headers, body: form });
    assert.equal(voice.status, 503);
    assert.deepEqual(await readdir(folder), []);
    const body = { text: "Hello" };
    assert.equal((await api(url, { method: "POST", token: teacher.token, body })).status, 201);
  });
});
