// A teacher reviews an Arabic word the child could not read in three tries: only that recording is
// kept, a teacher of Arabic gets it, and the parent reads the answer.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = await mkdtemp(path.join(tmpdir(), "arabic-review-"));
process.env.AUDIO_RETENTION_DAYS = "14";
process.env.AUDIO_DIR = folder;
process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
process.env.TEACHER_RECORDING_ACCESS = "on";

const { startTestApp, stopTestApp, api, apiUrl, registerParent, createChild, makeStaff } =
  await import("../../helpers/api.js");
const { default: ArabicAttempt } =
  await import("../../../src/features/arabic/models/ArabicAttempt.js");
const { default: AudioRecording } =
  await import("../../../src/features/quran/models/AudioRecording.js");
const { default: Notification } =
  await import("../../../src/features/accounts/models/Notification.js");
const { default: TeacherNote } =
  await import("../../../src/features/teaching/models/TeacherNote.js");
const { default: TeacherProfile } =
  await import("../../../src/features/teaching/models/TeacherProfile.js");
const { ARABIC } = await import("../../../src/features/arabic/services/arabicItems.js");

const [WORD, WORD_2] = ARABIC.words;
const DAY_MS = 24 * 60 * 60 * 1000;

describe("Arabic reading reviews", () => {
  let app;
  let admin;
  let arabicTeacher;
  let quranTeacher;
  let parent;
  let child;
  let decision;

  before(async () => {
    await startTestApp();
    ({ default: app } = await import("../../../src/app.js"));
    app.locals.aiClient = {
      checkWord: async ({ attemptId }) => ({
        kind: "result",
        result: {
          attemptId,
          model: "test",
          modelVersion: "test",
          decision,
          quality: "ok",
          findings: [],
          processingMs: 5,
        },
      }),
    };
    admin = await makeStaff("platform_admin");
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  beforeEach(async () => {
    for (const Model of [TeacherNote, AudioRecording, Notification]) await Model.deleteMany({});
    decision = "error";
    quranTeacher = await makeStaff("teacher");
    arabicTeacher = await makeStaff("teacher");
    await TeacherProfile.create({ teacherId: quranTeacher.id, subjects: ["quran"] });
    await TeacherProfile.create({ teacherId: arabicTeacher.id, subjects: ["arabic"] });
    parent = await registerParent();
    child = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
  });

  const assign = async (who) => {
    const res = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: child.id },
    });
    assert.equal(res.status, 201);
  };
  async function read(word = WORD) {
    const form = new FormData();
    form.set("clientAttemptId", randomUUID());
    form.set("audio", new Blob([Buffer.from(`voice ${decision}`)], { type: "audio/webm" }), "w.w");
    const res = await fetch(apiUrl(`/children/${child.id}/arabic/words/${word.code}/attempts`), {
      method: "POST",
      headers: { authorization: `Bearer ${parent.token}` },
      body: form,
    });
    assert.equal(res.status, 201);
    return res.json();
  }
  const readTimes = async (times, word) => {
    for (let i = 0; i < times; i += 1) await read(word);
  };
  const queue = async (who) => (await api("/teacher/notes", { token: who.token })).json.notes;
  const decide = (who, id, body) =>
    api(`/teacher/notes/${id}/decision`, { method: "POST", token: who.token, body });
  const reviews = () => api(`/children/${child.id}/arabic-reviews`, { token: parent.token });

  it("keeps only the third wrong reading, for 14 days, for the teacher of Arabic", async () => {
    await assign(quranTeacher);
    await assign(arabicTeacher);
    await readTimes(2);
    assert.equal(await AudioRecording.countDocuments({}), 0);
    await read();
    const recordings = await AudioRecording.find({}).lean();
    assert.equal(recordings.length, 1);
    const days = (recordings[0].expiresAt - recordings[0].createdAt) / DAY_MS;
    assert.ok(Math.abs(days - 14) < 0.01);

    assert.deepEqual(await queue(quranTeacher), []);
    const [note] = await queue(arabicTeacher);
    assert.equal(note.subject, "arabic");
    assert.equal(note.source, "reading_limit");
    assert.deepEqual(note.reading, { stage: "words", text: WORD.word });
    assert.deepEqual([note.surah, note.ayah, note.childId], [null, null, child.id]);
    const [notice, ...others] = await Notification.find({ type: "recitation_to_review" }).lean();
    assert.equal(others.length, 0);
    assert.equal(String(notice.userId), arabicTeacher.id);
    assert.match(notice.title.en, /has a new Arabic reading to review\.$/);

    const one = (await api(`/teacher/notes/${note.id}`, { token: arabicTeacher.token })).json.note;
    assert.equal(one.earlierAttempts.length, 2);
    const link = await api(`/teacher/notes/${note.id}/recording-link`, {
      method: "POST",
      token: arabicTeacher.token,
    });
    const played = await fetch(apiUrl(`/recordings?token=${link.json.token}`));
    assert.equal(played.status, 200);
    assert.equal(await played.text(), "voice error");
    const home = await api("/teacher/dashboard", { token: arabicTeacher.token });
    assert.equal(home.json.recitations[0].reading.text, WORD.word);
  });

  it("sends nothing when a reading was right", async () => {
    decision = "error";
    await readTimes(2);
    decision = "accepted";
    await read();
    await read(WORD_2);
    assert.equal(await TeacherNote.countDocuments({}), 0);
    assert.equal(await AudioRecording.countDocuments({}), 0);
  });

  it("the parent reads the review; the Quran tab and My students do not show it", async () => {
    await assign(arabicTeacher);
    decision = "uncertain";
    await readTimes(3);
    const [note] = await queue(arabicTeacher);
    assert.equal(note.source, "unsure_reading");
    assert.equal((await reviews()).json.waiting[0].text, WORD.word);
    const errors = [{ wordIndex: 1, code: "ERR_MEM_OMISSION" }];
    const coded = await decide(arabicTeacher, note.id, { decision: "needs_practice", errors });
    assert.equal(coded.status, 400);
    const sent = await decide(arabicTeacher, note.id, { decision: "correct", comment: "Lovely" });
    assert.equal(sent.status, 200);

    const { waiting, reviews: done } = (await reviews()).json;
    assert.equal(waiting.length, 0);
    assert.deepEqual([done[0].decision, done[0].comment], ["correct", "Lovely"]);
    const quran = (await api(`/children/${child.id}/quran-progress`, { token: parent.token })).json;
    assert.deepEqual([quran.progress.reviews, quran.progress.waitingForTeacher], [[], 0]);
    const progress = await api(`/children/${child.id}/arabic/progress`, { token: parent.token });
    assert.equal(progress.json.progress.words.done, 1);
    const students = await api("/teacher/children", { token: arabicTeacher.token });
    assert.equal(students.json.children[0].lastReview, null);

    const stranger = await registerParent();
    const theirs = await api(`/children/${child.id}/arabic-reviews`, { token: stranger.token });
    assert.equal(theirs.status, 404);
  });

  it("a recording that cannot be judged gives the child the try back", async () => {
    await assign(arabicTeacher);
    await readTimes(3);
    const [note] = await queue(arabicTeacher);
    await decide(arabicTeacher, note.id, { decision: "poor_audio" });
    assert.equal((await read()).tries, 3);
    assert.equal(await ArabicAttempt.countDocuments({ childId: child.id }), 4);
    assert.equal((await queue(arabicTeacher)).length, 1);
  });

  it("without a teacher of Arabic, any other one reviews it, without the child's name", async () => {
    await assign(quranTeacher);
    await readTimes(3);
    assert.deepEqual(await queue(quranTeacher), []);
    const [note] = await queue(arabicTeacher);
    assert.deepEqual([note.child, note.childId], [null, null]);
    const refused = await api(`/teacher/notes/${note.id}`, { token: quranTeacher.token });
    assert.equal(refused.status, 404);
    assert.equal((await decide(arabicTeacher, note.id, { decision: "correct" })).status, 200);
  });

  it("the parent chooses a reviewer among the teachers of the subject", async () => {
    await assign(quranTeacher);
    await assign(arabicTeacher);
    const url = `/children/${child.id}/review-teacher`;
    const { subjects } = (await api(url, { token: parent.token })).json;
    assert.equal(subjects.quran.reviewTeacherId, quranTeacher.id);
    assert.equal(subjects.arabic.reviewTeacherId, arabicTeacher.id);
    assert.equal(subjects.arabic.teachers.length, 1);
    const choose = (body) => api(url, { method: "PUT", token: parent.token, body });
    const wrong = await choose({ subject: "arabic", teacherId: quranTeacher.id });
    assert.equal(wrong.status, 409);
    assert.equal((await choose({ teacherId: quranTeacher.id })).status, 400);
  });
});
