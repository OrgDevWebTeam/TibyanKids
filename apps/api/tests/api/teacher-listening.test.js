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
const { default: Notification } = await import("../../src/Models/Notification.js");
const { default: QuranSession } = await import("../../src/Models/QuranSession.js");
const { default: TeacherAvailability } = await import("../../src/Models/TeacherAvailability.js");
const { default: TeacherProfile } = await import("../../src/Models/TeacherProfile.js");
const { tellRecitationsToReview } = await import("../../src/teaching/teacherNotices.js");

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

  const open = (who) => api(`/teacher/notes/${noteId}`, { token: who.token });
  const queue = async (who, status = "open") =>
    (await api(`/teacher/notes?status=${status}`, { token: who.token })).json;
  const decide = (who) =>
    api(`/teacher/notes/${noteId}/decision`, {
      method: "POST",
      token: who.token,
      body: { decision: "correct", comment: "Well done" },
    });
  const noTeacher = () => TeacherAssignment.deleteMany({});
  const assign = (who) =>
    api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: child.id },
    });
  const reviewTeacher = async (body, who = parent) =>
    api(`/children/${child.id}/review-teacher`, {
      token: who.token,
      ...(body && { method: "PUT", body: { subject: "quran", ...body } }),
    });

  it("a child without a teacher is reviewed by any teacher, who is not told who it is", async () => {
    await noTeacher();
    const list = await queue(otherTeacher);
    assert.deepEqual(list.open, { uncertain_ayah: 1 });
    assert.deepEqual([list.notes[0].child, list.notes[0].childId], [null, null]);
    assert.equal(
      (await api("/teacher/dashboard", { token: otherTeacher.token })).json.counts.recitations,
      1,
    );

    const read = await open(otherTeacher);
    assert.equal(read.status, 200);
    assert.ok(!JSON.stringify(read.json).includes(child.id));
    // It is this teacher's alone for a while
    assert.equal((await open(teacher)).status, 404);
    assert.equal((await queue(teacher)).notes.length, 0);
    assert.equal((await decide(teacher)).status, 404);

    const { token } = (await link(otherTeacher)).json;
    assert.equal((await play(token)).status, 200);
    const decided = await decide(otherTeacher);
    assert.equal(decided.status, 200);
    assert.equal(decided.json.note.childId, null);
    // Kept in the reviewer's own list, still without the child; not in another teacher's
    const [done] = (await queue(otherTeacher, "closed")).notes;
    assert.deepEqual([done.id, done.child], [noteId, null]);
    assert.equal((await queue(teacher, "closed")).notes.length, 0);
    // Never a student
    const mine = await api("/teacher/children", { token: otherTeacher.token });
    assert.deepEqual(mine.json.children, []);
  });

  it("a shared recitation goes back to the others when its teacher does not finish", async () => {
    await noTeacher();
    await open(otherTeacher);
    await TeacherNote.updateOne(
      { _id: noteId },
      { $set: { claimedAt: new Date(Date.now() - 31 * 60_000) } },
    );
    assert.equal((await open(teacher)).status, 200);
    assert.equal((await open(otherTeacher)).status, 404);
  });

  it("only one of two teachers who open a shared one at the same moment gets it", async () => {
    await noTeacher();
    const answers = await Promise.all([teacher, otherTeacher].map(open));
    assert.deepEqual(answers.map((res) => res.status).sort(), [200, 404]);
  });

  it("shares only recordings that are kept, with teachers of the Quran", async () => {
    await noTeacher();
    await TeacherProfile.create({ teacherId: otherTeacher.id, subjects: ["arabic"] });
    assert.equal((await open(otherTeacher)).status, 404);
    assert.equal((await queue(teacher)).notes.length, 1);
    await AudioRecording.collection.updateOne(
      { attemptId: (await TeacherNote.findById(noteId)).attemptId },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );
    assert.equal((await queue(teacher)).notes.length, 0);
    assert.equal((await open(teacher)).status, 404);
  });

  it("the first teacher reviews until the parent chooses another of the child's teachers", async () => {
    // Not one the child had no session with
    assert.equal((await reviewTeacher({ teacherId: otherTeacher.id })).status, 404);
    await assign(otherTeacher);
    const before = (await reviewTeacher()).json.subjects.quran;
    assert.equal(before.reviewTeacherId, teacher.id);
    assert.equal(before.teachers.length, 2);
    assert.equal((await open(otherTeacher)).status, 404);

    const res = await reviewTeacher({ teacherId: otherTeacher.id });
    assert.equal(res.json.subjects.quran.reviewTeacherId, otherTeacher.id);
    // Only for the Quran
    assert.equal(res.json.subjects.arabic.reviewTeacherId, teacher.id);
    // What was waiting moves too, with the child's name
    assert.equal((await queue(otherTeacher)).notes[0].childId, child.id);
    assert.equal((await queue(teacher)).notes.length, 0);
    assert.equal((await link(teacher)).status, 404);
    assert.equal((await link(otherTeacher)).status, 201);

    // The chosen teacher left: the first one again
    await TeacherAssignment.updateMany(
      { teacherId: otherTeacher.id },
      { $set: { status: "ended", endedAt: new Date() } },
    );
    assert.equal((await reviewTeacher()).json.subjects.quran.reviewTeacherId, teacher.id);
    const stranger = await registerParent();
    assert.equal((await reviewTeacher({ teacherId: teacher.id }, stranger)).status, 404);
  });

  it("tells the teachers who are available now about a shared one, without the child", async () => {
    await noTeacher();
    await Notification.deleteMany({});
    const allDay = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: 0, end: 1440 }));
    await TeacherAvailability.create({
      teacherId: teacher.id,
      timeZone: "Asia/Amman",
      windows: allDay,
    });
    const session = { _id: attempt._id, childId: child.id, familyId: parent.familyId };
    await tellRecitationsToReview(session);
    await tellRecitationsToReview(session);
    const notices = await Notification.find({ type: "recitation_to_review" }).lean();
    assert.equal(notices.length, 1);
    assert.equal(String(notices[0].userId), teacher.id);
    assert.equal(notices[0].childId, undefined);
    assert.equal(await QuranSession.countDocuments({}), 0);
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
