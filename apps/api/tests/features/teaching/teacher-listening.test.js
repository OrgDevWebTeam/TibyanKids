// A teacher listens to a recording to decide a note (FR-QUR-006), with storing and teacher
// listening on, and the recording's metadata (size and checksum)
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = await mkdtemp(path.join(tmpdir(), "teacher-listening-"));
process.env.AUDIO_RETENTION_DAYS = "30";
process.env.AUDIO_DIR = folder;
process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
process.env.TEACHER_RECORDING_ACCESS = "on";

const { startTestApp, stopTestApp, api, apiUrl, registerParent, createChild, makeStaff } =
  await import("../../helpers/api.js");
const { default: AudioRecording } =
  await import("../../../src/features/quran/models/AudioRecording.js");
const { default: AuditEvent } = await import("../../../src/shared/models/AuditEvent.js");
const { default: QuranAttempt } =
  await import("../../../src/features/quran/models/QuranAttempt.js");
const { default: TeacherAssignment } =
  await import("../../../src/features/teaching/models/TeacherAssignment.js");
const { default: TeacherNote } =
  await import("../../../src/features/teaching/models/TeacherNote.js");
const { default: Notification } =
  await import("../../../src/features/accounts/models/Notification.js");
const { default: QuranSession } =
  await import("../../../src/features/quran/models/QuranSession.js");
const { default: TeacherAvailability } =
  await import("../../../src/features/teaching/models/TeacherAvailability.js");
const { default: TeacherProfile } =
  await import("../../../src/features/teaching/models/TeacherProfile.js");
const { tellRecitationsToReview } =
  await import("../../../src/features/teaching/services/teacherNotices.js");

const { cleanUpRecordings } = await import("../../../src/shared/storage/recordingRemoval.js");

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
    ({ default: app } = await import("../../../src/app.js"));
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
    await TeacherAvailability.deleteMany({});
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
  // The start of a WebM file, then something to look for on the disk
  const words = Buffer.concat([
    Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
    Buffer.from("what the teacher said"),
  ]);
  async function decideWithVoice(who, fields = {}, sound = words) {
    const form = new FormData();
    for (const [name, value] of Object.entries({ decision: "correct", ...fields })) {
      form.set(name, value);
    }
    form.set("audio", new Blob([sound], { type: "audio/webm" }), "voice.webm");
    const res = await fetch(apiUrl(`/teacher/notes/${noteId}/decision`), {
      method: "POST",
      headers: { authorization: `Bearer ${who.token}` },
      body: form,
    });
    return { status: res.status, json: await res.json() };
  }
  const hear = (path, who) =>
    fetch(apiUrl(path), { headers: { authorization: `Bearer ${who.token}` } });
  const reviewVoice = (who = parent, c = child) =>
    hear(`/children/${c.id}/recitation-attempts/${attempt._id}/review-voice`, who);
  const progress = async () =>
    (await api(`/children/${child.id}/quran-progress`, { token: parent.token })).json.progress;
  const files = async () => (await readdir(folder, { recursive: true })).length;

  it("the parent hears the waiting recording, then what the teacher said about it", async () => {
    let now = await progress();
    assert.deepEqual([now.waiting[0].hasRecording, now.reviews], [true, []]);

    const sent = await decideWithVoice(teacher);
    assert.equal(sent.status, 200, JSON.stringify(sent.json));
    assert.deepEqual([sent.json.note.comment, sent.json.note.voice.available], [null, true]);
    assert.doesNotMatch(JSON.stringify(sent.json), /storageKey|sha256/);

    now = await progress();
    const [review] = now.reviews;
    assert.deepEqual(
      [now.waiting, review.attemptId, review.hasRecording, review.comment, review.voice.available],
      [[], attempt._id, true, null, true],
    );
    const heard = await reviewVoice();
    assert.deepEqual([heard.status, heard.headers.get("content-type")], [200, "audio/webm"]);
    assert.deepEqual(Buffer.from(await heard.arrayBuffer()), words);
    const again = await hear(`/teacher/notes/${noteId}/voice`, teacher);
    assert.deepEqual(Buffer.from(await again.arrayBuffer()), words);
  });

  it("a review has only what was sent: text, a voice, both or neither", async () => {
    await decideWithVoice(teacher, { decision: "needs_practice", comment: " Slowly " });
    let [review] = (await progress()).reviews;
    assert.deepEqual([review.comment, review.voice.available], ["Slowly", true]);

    await TeacherNote.updateOne(
      { _id: noteId },
      { $set: { status: "open", comment: null }, $unset: { voice: 1 } },
    );
    await decide(teacher);
    [review] = (await progress()).reviews;
    assert.deepEqual([review.comment, review.voice], ["Well done", null]);
    assert.equal((await reviewVoice()).status, 404);
  });

  it("nobody else hears the teacher's voice", async () => {
    await decideWithVoice(teacher);
    const stranger = await registerParent();
    const theirs = await createChild(stranger.token);
    const sibling = await createChild(parent.token);
    assert.equal((await reviewVoice(stranger)).status, 404);
    assert.equal((await reviewVoice(stranger, theirs)).status, 404);
    assert.equal((await reviewVoice(parent, sibling)).status, 404);
    assert.equal((await hear(`/teacher/notes/${noteId}/voice`, otherTeacher)).status, 404);
  });

  it("keeps no file for a review that was refused", async () => {
    const before = await files();
    assert.equal(
      (await decideWithVoice(teacher, {}, Buffer.from("<html>not a sound</html>"))).status,
      400,
    );
    assert.equal((await decideWithVoice(teacher, { decision: "noted" })).status, 400);
    assert.equal((await TeacherNote.findById(noteId)).status, "open");
    await decide(teacher);
    assert.equal((await decideWithVoice(teacher)).status, 409);
    assert.equal(await files(), before);
  });

  it("deletes the voice on its date and when consent is withdrawn, and keeps the review", async () => {
    const before = await files();
    await decideWithVoice(teacher, { comment: "Well done" });
    assert.equal(await files(), before + 1);
    await TeacherNote.updateOne({ _id: noteId }, { "voice.expiresAt": new Date(Date.now() - 1) });
    assert.equal((await reviewVoice()).status, 404);
    await cleanUpRecordings();
    assert.equal(await files(), before);
    const [review] = (await progress()).reviews;
    assert.deepEqual([review.comment, review.voice.available], ["Well done", false]);

    await TeacherNote.updateOne(
      { _id: noteId },
      { $set: { status: "open" }, $unset: { voice: 1 } },
    );
    await decideWithVoice(teacher);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "withdrawn", policyVersion: "v1" },
    });
    const note = await TeacherNote.findById(noteId).select("+voice.storageKey");
    assert.ok(note.voice.removedAt && !note.voice.storageKey);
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

  it("goes only to the teachers who were available when it was recorded, or to all when nobody was", async () => {
    await noTeacher();
    // A Wednesday, 10:00 in Amman
    await AudioRecording.collection.updateOne(
      { attemptId: (await TeacherNote.findById(noteId)).attemptId },
      { $set: { createdAt: new Date("2026-12-23T07:00:00.000Z") } },
    );
    const hours = (who, start, end) =>
      TeacherAvailability.create({
        teacherId: who.id,
        timeZone: "Asia/Amman",
        windows: [{ weekday: 3, start: start * 60, end: end * 60 }],
      });
    const seenBy = async (who) => (await queue(who)).notes.length;

    // Nobody was there: every teacher can take it
    await hours(teacher, 14, 16);
    assert.deepEqual([await seenBy(teacher), await seenBy(otherTeacher)], [1, 1]);

    await hours(otherTeacher, 9, 11);
    assert.deepEqual([await seenBy(teacher), await seenBy(otherTeacher)], [0, 1]);
    assert.equal((await open(teacher)).status, 404);

    await Notification.deleteMany({});
    await tellRecitationsToReview({
      _id: attempt._id,
      childId: child.id,
      familyId: parent.familyId,
    });
    const told = await Notification.find({ type: "recitation_to_review" }).lean();
    assert.deepEqual(
      told.map((notice) => String(notice.userId)),
      [otherTeacher.id],
    );
    assert.equal((await open(otherTeacher)).status, 200);

    // Once the child has a teacher, it is that teacher's, whatever their hours
    await TeacherNote.updateOne({ _id: noteId }, { $set: { claimedBy: null, claimedAt: null } });
    await assign(teacher);
    assert.deepEqual([await seenBy(teacher), await seenBy(otherTeacher)], [1, 0]);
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
