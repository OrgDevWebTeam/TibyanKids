// A teacher listens to a recording to decide a note (FR-QUR-006), with storing and teacher
// listening on, and the recording's metadata (size and checksum)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = await mkdtemp(path.join(tmpdir(), "teacher-listening-"));
process.env.AUDIO_RETENTION_DAYS = "30";
process.env.AUDIO_DIR = folder;
process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
process.env.TEACHER_RECORDING_ACCESS = "on";

const { startTestApp, stopTestApp, api, apiUrl, registerParent, createChild, makeStaff } =
  await import("../helpers/api.js");
const { default: AudioRecording } = await import("../../src/Models/AudioRecording.js");
const { default: AuditEvent } = await import("../../src/Models/AuditEvent.js");
const { default: QuranAttempt } = await import("../../src/Models/QuranAttempt.js");
const { default: TeacherAssignment } = await import("../../src/Models/TeacherAssignment.js");
const { default: TeacherNote } = await import("../../src/Models/TeacherNote.js");

const voice = Buffer.from("the voice of a child, for the teacher");

describe("teacher listening (FR-QUR-006)", () => {
  let app;
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;
  let attempt;
  let noteId;

  before(async () => {
    await startTestApp();
    ({ default: app } = await import("../../src/app.js"));
    app.locals.aiClient = {
      async analyzeRecitation(request) {
        return {
          kind: "result",
          result: {
            attemptId: request.attemptId,
            model: "combined",
            modelVersion: "test",
            decision: "uncertain",
            quality: "ok",
            findings: [],
            processingMs: 5,
          },
        };
      },
    };
    admin = await makeStaff("platform_admin");
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await TeacherNote.deleteMany({});
    await TeacherAssignment.deleteMany({});
    await AuditEvent.collection.deleteMany({});
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: child.id },
    });

    // A real upload, so the recording is kept the way the app keeps it
    const form = new FormData();
    form.set("clientAttemptId", randomUUID());
    form.set("surah", "112");
    form.set("ayah", "1");
    form.set("level", "beginner");
    form.set("audio", new Blob([voice], { type: "audio/webm" }), "r.webm");
    const res = await fetch(apiUrl(`/children/${child.id}/recitation-attempts`), {
      method: "POST",
      headers: { authorization: `Bearer ${parent.token}` },
      body: form,
    });
    assert.equal(res.status, 201);
    attempt = (await res.json()).attempt;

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
    noteId = String(note._id);
  });

  const link = (who = teacher) =>
    api(`/teacher/notes/${noteId}/recording-link`, { method: "POST", token: who.token });
  const play = (token) => fetch(apiUrl(`/recordings?token=${token}`));

  it("keeps the metadata of every upload, and the size and checksum of the recording", async () => {
    const stored = await QuranAttempt.findById(attempt._id).lean();
    assert.deepEqual(stored.audio, { contentType: "audio/webm", bytes: voice.length });
    const recording = await AudioRecording.findOne({ attemptId: attempt._id }).lean();
    assert.equal(recording.bytes, voice.length);
    assert.match(recording.sha256, /^[0-9a-f]{64}$/);
  });

  it("the assigned teacher gets a link that plays the recording, audited", async () => {
    const res = await link();
    assert.equal(res.status, 201);
    const played = await play(res.json.token);
    assert.equal(played.status, 200);
    assert.deepEqual(Buffer.from(await played.arrayBuffer()), voice);

    const events = await AuditEvent.find({ action: "child.data_accessed" }).lean();
    assert.equal(events.length, 1);
    assert.equal(String(events[0].actorId), teacher.id);
    assert.equal(events[0].meta.reason, "recitation recording, teacher review");
  });

  it("another teacher gets no link, and a link stops working when the assignment ends", async () => {
    assert.equal((await link(otherTeacher)).status, 404);
    assert.equal((await link(parent)).status, 403);

    const { token } = (await link()).json;
    const assignment = await TeacherAssignment.findOne({ teacherId: teacher.id });
    await api(`/admin/teacher-assignments/${assignment._id}/end`, {
      method: "PATCH",
      token: admin.token,
    });
    assert.equal((await play(token)).status, 404);
  });

  it("a damaged or replaced file is never played", async () => {
    const { token } = (await link()).json;
    // The file no longer matches the checksum saved with it, as if it was replaced
    const recording = await AudioRecording.findOne({ attemptId: attempt._id });
    await AudioRecording.collection.updateOne(
      { _id: recording._id },
      { $set: { sha256: "0".repeat(64) } },
    );
    const errors = [];
    const original = console.error;
    console.error = (message) => errors.push(message);
    try {
      assert.equal((await play(token)).status, 404);
    } finally {
      console.error = original;
    }
    assert.ok(errors.some((m) => m.includes("checksum")));
  });
});
