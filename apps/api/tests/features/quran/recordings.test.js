import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import AudioRecording from "../../../src/features/quran/models/AudioRecording.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Child from "../../../src/features/children/models/Child.js";
import Family from "../../../src/features/accounts/models/Family.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherNote from "../../../src/features/teaching/models/TeacherNote.js";
import User from "../../../src/features/accounts/models/User.js";
import { audioExpiryFor } from "../../../src/shared/storage/audioExpiry.js";

describe("listening to a recording (SEC-003)", () => {
  const audio = Buffer.from("the voice of a child");
  let folder;
  let audioStorage;
  let audioTokens;
  let parent;
  let child;
  let attempt;
  let recording;

  before(async () => {
    // Set before the app starts, so recordings are kept, in a temporary folder
    folder = await mkdtemp(path.join(tmpdir(), "recordings-"));
    process.env.AUDIO_RETENTION_DAYS = "30";
    process.env.TEACHER_RECORDING_ACCESS = "off";
    process.env.AUDIO_DIR = folder;
    process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
    await startTestApp();
    ({ audioStorage, audioTokens } =
      await import("../../../src/shared/storage/childRecordings.js"));
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  // Every test starts with a new parent, whose child has one recording
  beforeEach(async () => {
    parent = await registerParent();
    child = await createChild(parent.token);
    await consent("granted");
    const owner = { familyId: parent.familyId, childId: child.id };
    attempt = await QuranAttempt.create({
      ...owner,
      clientAttemptId: "rec-1",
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
    recording = await AudioRecording.create({
      ...owner,
      attemptId: attempt._id,
      storageKey: await audioStorage.save(audio),
      contentType: "audio/webm",
      expiresAt: audioExpiryFor(new Date(), 30),
    });
  });

  const consent = (status) =>
    api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status, policyVersion: "v1" },
    });

  const askLink = ({ token = parent.token, childId = child.id, attemptId = attempt._id } = {}) =>
    api(`/children/${childId}/recitation-attempts/${attemptId}/recording-link`, {
      method: "POST",
      token,
    });
  const getToken = async () => (await askLink()).json.token;
  const play = (token) => fetch(apiUrl(`/recordings?token=${token}`));

  // Makes the recording older than its delete date. Only a test may change it.
  const expire = () =>
    AudioRecording.collection.updateOne(
      { _id: recording._id },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

  it("refuses the assigned teacher while teacher listening is off (FR-QUR-006)", async () => {
    const teacher = await makeStaff("teacher");
    const admin = await makeStaff("platform_admin");
    await TeacherAssignment.create({
      teacherId: teacher.id,
      childId: child.id,
      familyId: parent.familyId,
      assignedBy: admin.id,
    });
    const note = await TeacherNote.create({
      familyId: parent.familyId,
      childId: child.id,
      sessionId: attempt._id,
      source: "uncertain_ayah",
      surah: 112,
      ayah: 1,
      attemptId: attempt._id,
      aiDecision: "uncertain",
    });

    // The teacher sees the note, but gets no link to the recording
    const res = await api(`/teacher/notes/${note._id}/recording-link`, {
      method: "POST",
      token: teacher.token,
    });
    assert.equal(res.status, 404);
    // and a valid token for the recording plays nothing
    const token = audioTokens.create({ recordingId: recording._id, userId: teacher.id });
    assert.equal((await play(token)).status, 404);
  });

  it("gives the parent a link that plays the recording", async () => {
    const link = await askLink();
    assert.equal(link.status, 201);
    assert.equal(link.json.expiresInSeconds, 300);

    const res = await play(link.json.token);
    assert.equal(res.status, 200);
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), audio);
  });

  it("sends safe headers", async () => {
    const { headers } = await play(await getToken());

    assert.equal(headers.get("content-type"), "audio/webm");
    assert.equal(headers.get("cache-control"), "no-store");
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("referrer-policy"), "no-referrer");
    assert.equal(headers.get("cross-origin-resource-policy"), "cross-origin");
  });

  it("never gives the file name", async () => {
    const { storageKey } = await AudioRecording.findById(recording._id).select("+storageKey");
    const link = await askLink();
    const payload = Buffer.from(link.json.token.split(".")[1], "base64url").toString();

    assert.equal(JSON.stringify(link.json).includes(storageKey), false);
    assert.equal(payload.includes(storageKey), false);
  });

  it("gives no link without a login, to another family, or for another attempt", async () => {
    const other = await registerParent();

    assert.equal((await askLink({ token: null })).status, 401);
    assert.equal((await askLink({ token: other.token })).status, 404);
    assert.equal((await askLink({ attemptId: new mongoose.Types.ObjectId() })).status, 404);
    assert.equal((await askLink({ attemptId: "not-an-id" })).status, 400);
    assert.equal(
      await AuditEvent.countDocuments({ action: "access.denied", actorId: other.userId }),
      1,
    );
  });

  it("gives no link for another child's attempt through your own child", async () => {
    const other = await registerParent();
    const ownChild = await createChild(other.token);
    await api("/consents", {
      method: "POST",
      token: other.token,
      body: { childId: ownChild.id, status: "granted", policyVersion: "v1" },
    });

    assert.equal((await askLink({ token: other.token, childId: ownChild.id })).status, 404);
  });

  it("refuses a wrong token, a login token or no token", async () => {
    for (const token of ["abc", parent.token, "", "a&token=b"]) {
      assert.equal((await play(token)).status, 401, token);
    }
    assert.equal((await fetch(apiUrl("/recordings"))).status, 401);
  });

  it("cannot be used to sign in", async () => {
    const res = await api("/children", { token: await getToken() });

    assert.equal(res.status, 401);
  });

  it("refuses a token of a user from another family", async () => {
    const other = await registerParent();
    const token = audioTokens.create({ recordingId: recording._id, userId: other.userId });

    assert.equal((await play(token)).status, 404);
  });

  // Changes the child directly, so the recording is not deleted with it
  const deactivate = () =>
    Child.updateOne({ _id: child.id }, { $set: { status: "pending_consent" } });

  // Each of these happens AFTER the link was made
  const laterEvents = {
    "consent is withdrawn": () => consent("withdrawn"),
    "the child is archived": () =>
      api(`/children/${child.id}/archive`, { method: "PATCH", token: parent.token }),
    "the child is not active, but the recording is still there": deactivate,
    "the recording expires": expire,
    "the recording is deleted": () => AudioRecording.deleteOne({ _id: recording._id }),
    "the file is gone": () => rm(folder, { recursive: true, force: true }),
    "the account is suspended": () =>
      User.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(String(parent.userId)) },
        { $set: { status: "suspended" } },
      ),
    "the family is suspended": () =>
      Family.updateOne({ _id: parent.familyId }, { $set: { status: "suspended" } }),
  };
  for (const [name, happen] of Object.entries(laterEvents)) {
    it(`stops a link from working when ${name}`, async () => {
      const token = await getToken();
      await happen();

      assert.equal((await play(token)).status, 404);
      assert.equal(
        await AuditEvent.countDocuments({ action: "child.data_accessed", targetId: child.id }),
        0,
      );
    });
  }

  it("gives no new link when the child is not active", async () => {
    await Child.updateOne({ _id: child.id }, { $set: { status: "pending_consent" } });

    assert.equal((await askLink()).status, 404);
  });

  it("gives no new link when the recording has expired", async () => {
    await expire();

    assert.equal((await askLink()).status, 404);
  });

  it("writes down who listened (SEC-007)", async () => {
    await play(await getToken());

    const [event] = await AuditEvent.find({ action: "child.data_accessed", targetId: child.id });
    assert.equal(String(event.actorId), String(parent.userId));
    assert.equal(event.actorRole, "parent");
  });

  it("sends nothing when listening cannot be written down", async (t) => {
    t.mock.method(console, "error", () => {});
    t.mock.method(AuditEvent, "create", async () => {
      throw new Error("database problem");
    });

    assert.equal((await play(await getToken())).status, 500);
  });
});
