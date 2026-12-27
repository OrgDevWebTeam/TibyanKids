import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import { startTestApp, stopTestApp, api, registerParent, createChild } from "../../helpers/api.js";
import AudioRecording from "../../../src/features/quran/models/AudioRecording.js";
import Child from "../../../src/features/children/models/Child.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const daysFromNow = (days) => new Date(Date.now() + days * DAY_MS);

describe("deleting recordings (SEC-006)", () => {
  let folder;
  let audioStorage;
  let removal;
  let parent;
  let child;
  let kept;

  before(async () => {
    // Set before the app starts, so recordings are kept, in a temporary folder
    folder = await mkdtemp(path.join(tmpdir(), "recordings-"));
    process.env.AUDIO_RETENTION_DAYS = "30";
    process.env.AUDIO_DIR = folder;
    process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
    await startTestApp();
    ({ audioStorage } = await import("../../../src/shared/storage/childRecordings.js"));
    removal = await import("../../../src/shared/storage/recordingRemoval.js");
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  // Every test starts with one child to test with, and the recording of another active child,
  // which must always be kept
  beforeEach(async () => {
    await rm(folder, { recursive: true, force: true });
    await AudioRecording.deleteMany();
    parent = await registerParent();
    child = await activeChild();
    kept = await record((await activeChild()).id);
  });

  const consent = (childId, status) =>
    api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId, status, policyVersion: "v1" },
    });

  const activeChild = async () => {
    const newChild = await createChild(parent.token);
    await consent(newChild.id, "granted");
    return newChild;
  };

  // Saves a file and its record, and returns the name of the file. Written directly, because no
  // attempt is needed here.
  const record = async (
    childId = child.id,
    expiresAt = daysFromNow(30),
    { attemptId = new mongoose.Types.ObjectId(), createdAt } = {},
  ) => {
    const storageKey = await audioStorage.save(Buffer.from("voice"));
    await AudioRecording.collection.insertOne({
      childId: new mongoose.Types.ObjectId(childId),
      attemptId,
      storageKey,
      expiresAt,
      ...(createdAt ? { createdAt } : {}),
    });
    return storageKey;
  };

  // A teacher note on this attempt. Written directly: only its source and attempt matter here.
  const noteOn = (attemptId, source) =>
    TeacherNote.collection.insertOne({
      childId: new mongoose.Types.ObjectId(child.id),
      attemptId,
      source,
    });

  // Makes a file look as if it was saved some days ago
  const makeOld = (key, days) =>
    utimes(path.join(folder, key), daysFromNow(-days), daysFromNow(-days));

  // The files and the records must both be exactly these
  const assertLeft = async (...keys) => {
    const records = await AudioRecording.find().select("+storageKey").lean();
    assert.deepEqual((await readdir(folder)).sort(), keys.toSorted());
    assert.deepEqual(records.map((r) => r.storageKey).sort(), keys.toSorted());
  };

  // Deleting this one file fails
  const failFor = (t, key) => {
    const remove = audioStorage.remove;
    const log = t.mock.method(console, "error", () => {});
    t.mock.method(audioStorage, "remove", async (name) => {
      if (name === key) throw new Error(`cannot delete ${key}`);
      return remove(name);
    });
    return log;
  };

  it("deletes them when consent is withdrawn", async () => {
    await record();
    await record();

    assert.equal((await consent(child.id, "withdrawn")).status, 201);
    await assertLeft(kept);
  });

  it("deletes them when the child is archived", async () => {
    await record();

    const res = await api(`/children/${child.id}/archive`, {
      method: "PATCH",
      token: parent.token,
    });
    assert.equal(res.status, 200);
    await assertLeft(kept);
  });

  it("still withdraws consent when deleting fails, and tries again in the next cleanup", async (t) => {
    const stuck = await record();
    await record();
    const log = failFor(t, stuck);

    assert.equal((await consent(child.id, "withdrawn")).status, 201);
    await assertLeft(kept, stuck);
    assert.equal(log.mock.callCount(), 1);
    assert.equal(log.mock.calls[0].arguments.join().includes(stuck), false);

    t.mock.restoreAll();
    await removal.cleanUpRecordings();
    await assertLeft(kept);
  });

  it("deletes a session's recordings that did not become a review, when its notes are made", async () => {
    const [reviewed, sampled, other] = [1, 2, 3].map(() => new mongoose.Types.ObjectId());
    await noteOn(reviewed, "retry_limit");
    await noteOn(sampled, "review_sample");
    const keep = await record(child.id, daysFromNow(30), { attemptId: reviewed });
    await record(child.id, daysFromNow(30), { attemptId: sampled });
    await record(child.id, daysFromNow(30), { attemptId: other });

    await removal.dropUnreviewedRecordings({
      _id: new mongoose.Types.ObjectId(),
      tries: [{ attemptId: reviewed }, { attemptId: sampled }, { attemptId: other }],
    });
    await assertLeft(kept, keep);
  });

  it("the cleanup deletes day-old recordings that never became a review", async () => {
    const [reviewed, lone] = [1, 2].map(() => new mongoose.Types.ObjectId());
    await noteOn(reviewed, "uncertain_ayah");
    const old = { createdAt: daysFromNow(-2) };
    const keep = await record(child.id, daysFromNow(30), { ...old, attemptId: reviewed });
    await record(child.id, daysFromNow(30), { ...old, attemptId: lone });
    // A newer one may still become a review: its session has not ended yet
    const newer = await record(child.id, daysFromNow(30), { createdAt: new Date() });

    await removal.cleanUpRecordings();
    await assertLeft(kept, keep, newer);
  });

  it("the cleanup deletes expired recordings, also when one of them fails", async (t) => {
    const stuck = await record(child.id, daysFromNow(-2));
    await record(child.id, daysFromNow(-1));
    const later = await record(child.id, daysFromNow(1));
    failFor(t, stuck);

    await removal.cleanUpRecordings();
    await assertLeft(kept, stuck, later);
  });

  it("the cleanup deletes the record when the file is already gone", async () => {
    const gone = await record(child.id, daysFromNow(-1));
    await audioStorage.remove(gone);

    await removal.cleanUpRecordings();
    await assertLeft(kept);
  });

  it("the cleanup deletes recordings of a child that does not exist", async () => {
    await record(String(new mongoose.Types.ObjectId()));

    await removal.cleanUpRecordings();
    await assertLeft(kept);
  });

  it("the cleanup deletes an old file without a record", async () => {
    const lost = await audioStorage.save(Buffer.from("voice"));
    await makeOld(lost, 31);

    await removal.cleanUpRecordings();
    await assertLeft(kept);
  });

  it("the cleanup keeps a newer file without a record, an old file with one, and other files", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    const newer = await audioStorage.save(Buffer.from("voice"));
    await makeOld(newer, 29);
    await makeOld(kept, 400);
    await writeFile(path.join(folder, "notes.txt"), "not a recording");
    await makeOld("notes.txt", 400);

    await removal.cleanUpRecordings();
    assert.deepEqual((await readdir(folder)).sort(), [newer, kept, "notes.txt"].sort());
    assert.equal(log.mock.callCount(), 0);
  });

  it("the cleanup goes on when one part of it fails", async (t) => {
    await record(child.id, daysFromNow(-1));
    const lost = await audioStorage.save(Buffer.from("voice"));
    await makeOld(lost, 31);
    const log = t.mock.method(console, "error", () => {});
    t.mock.method(Child, "distinct", async () => {
      throw new Error("database problem");
    });

    await removal.cleanUpRecordings();
    await assertLeft(kept);
    assert.equal(log.mock.callCount(), 1);
  });

  it("the cleanup has nothing to do when no folder exists yet", async (t) => {
    const log = t.mock.method(console, "error", () => {});
    await AudioRecording.deleteMany();
    await rm(folder, { recursive: true, force: true });

    await removal.cleanUpRecordings();
    assert.equal(log.mock.callCount(), 0);
  });

  it("the cleanup runs at the start and then every hour", async (t) => {
    t.mock.timers.enable({ apis: ["setInterval"] });
    const find = t.mock.method(AudioRecording, "find");
    const expiredSearches = () =>
      find.mock.calls.filter((call) => call.arguments[0]?.expiresAt).length;

    removal.startRecordingCleanup();
    assert.equal(expiredSearches(), 1);
    t.mock.timers.tick(60 * 60 * 1000);
    assert.equal(expiredSearches(), 2);
    await removal.cleanUpRecordings(); // lets the two runs above finish
  });
});
