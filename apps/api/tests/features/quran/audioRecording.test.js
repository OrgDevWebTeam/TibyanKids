import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import AudioRecording from "../../../src/features/quran/models/AudioRecording.js";
import Child from "../../../src/features/children/models/Child.js";
import Family from "../../../src/features/accounts/models/Family.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import { audioExpiryFor } from "../../../src/shared/storage/audioExpiry.js";
import { connectTestDb, clearTestDb, disconnectTestDb } from "../../helpers/db.js";

describe("audio recordings (SEC-006)", () => {
  let child;
  let attempt;

  const newId = () => new mongoose.Types.ObjectId();

  const makeChild = async (status = "active") => {
    const family = await Family.create({ name: "Family", parentId: newId() });
    const dateOfBirth = new Date(Date.UTC(new Date().getUTCFullYear() - 8, 0, 1));
    return Child.create({ name: "Sara", dateOfBirth, familyId: family._id, status });
  };

  const makeAttempt = (owner) =>
    QuranAttempt.create({
      familyId: owner.familyId,
      childId: owner._id,
      clientAttemptId: "recording-1",
      surah: 112,
      ayah: 1,
      level: "beginner",
      result: {
        model: "test",
        modelVersion: "1",
        decision: "accepted",
        quality: "ok",
        findings: [],
        processingMs: 1,
      },
    });

  const recording = (changes) => ({
    familyId: child.familyId,
    childId: child._id,
    attemptId: attempt._id,
    storageKey: "file.bin",
    contentType: "audio/webm",
    expiresAt: audioExpiryFor(new Date(), 30),
    ...changes,
  });

  // Passes when saving fails because of this field
  const refuses = (changes, field) =>
    assert.rejects(AudioRecording.create(recording(changes)), (error) =>
      Boolean(error.errors?.[field]),
    );

  before(async () => {
    await connectTestDb();
    await AudioRecording.init(); // the unique index must exist before the tests
  });
  after(disconnectTestDb);
  beforeEach(async () => {
    await clearTestDb();
    child = await makeChild();
    attempt = await makeAttempt(child);
  });

  it("is saved, and hides the file name", async () => {
    const { _id } = await AudioRecording.create(recording());

    assert.equal((await AudioRecording.findById(_id)).storageKey, undefined);
    const withKey = await AudioRecording.findById(_id).select("+storageKey");
    assert.equal(withKey.storageKey, "file.bin");
  });

  it("needs every field", async () => {
    for (const field of Object.keys(recording())) await refuses({ [field]: undefined }, field);
  });

  it("refuses a child of another family, or one who is not active", async () => {
    await refuses({ familyId: newId() }, "familyId");

    const pending = await makeChild("pending_consent");
    await refuses({ childId: pending._id, familyId: pending.familyId }, "childId");
  });

  it("refuses an attempt of another child", async () => {
    const other = await makeChild();

    await refuses({ childId: other._id, familyId: other.familyId }, "attemptId");
  });

  it("refuses a type that is not audio", async () => {
    for (const contentType of ["text/html", "audio/", "audio/webm\r\nx: y"]) {
      await refuses({ contentType }, "contentType");
    }
  });

  it("keeps one recording per attempt", async () => {
    await AudioRecording.create(recording());

    await assert.rejects(AudioRecording.create(recording()), { code: 11000 });
  });

  it("cannot be given more time later", async () => {
    const saved = await AudioRecording.create(recording());
    const { expiresAt } = saved;

    saved.expiresAt = audioExpiryFor(new Date(), 365);
    await saved.save();
    assert.deepEqual((await AudioRecording.findById(saved._id)).expiresAt, expiresAt);
  });

  it("expires after the given number of days", () => {
    const recordedAt = new Date("2026-12-01T10:00:00Z");

    assert.deepEqual(audioExpiryFor(recordedAt, 30), new Date("2026-12-31T10:00:00Z"));
  });
});
