// A child signed in by QR uses the app from start to end: every screen open to them really works with
// their own login. What is closed to them is in child-login.test.js.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import mongoose from "mongoose";
import sharp from "sharp";
import {
  startTestApp,
  stopTestApp,
  api,
  apiUrl,
  registerParent,
  createChild,
  makeStaff,
} from "../../helpers/api.js";
import { takeTrack } from "../../helpers/placement.js";
import AuditEvent from "../../../src/shared/models/AuditEvent.js";
import Booking from "../../../src/features/teaching/models/Booking.js";
import Child from "../../../src/features/children/models/Child.js";
import Competency from "../../../src/features/progress/models/Competency.js";
import Content from "../../../src/features/content/models/Content.js";
import GroupSession from "../../../src/features/teaching/models/GroupSession.js";
import QuranAttempt from "../../../src/features/quran/models/QuranAttempt.js";
import QuranLesson from "../../../src/features/quran/models/QuranLesson.js";
import StoryTask from "../../../src/features/tasks/models/StoryTask.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";

const MINUTE = 60 * 1000;
const newId = () => new mongoose.Types.ObjectId();

describe("the app with a child's own login", () => {
  let folder;
  let parent;
  let teacher;
  let child;
  let token; // the child's
  let competency;
  let aiCalls;

  before(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "child-flows-"));
    process.env.UPLOAD_DIR = folder;
    await startTestApp();
    const { default: app } = await import("../../../src/app.js");
    // A fake AI service that accepts everything and remembers what it was sent
    aiCalls = [];
    const accept = async (request) => {
      aiCalls.push(request);
      return {
        kind: "result",
        result: {
          attemptId: request.attemptId,
          model: "test",
          modelVersion: "1",
          decision: "accepted",
          quality: "ok",
          findings: [],
          processingMs: 1,
        },
      };
    };
    app.locals.aiClient = { analyzeRecitation: accept, checkWord: accept };

    parent = await registerParent();
    child = await createChild(parent.token);
    await ok("/consents", {
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    teacher = await makeStaff("teacher");
    await ok("/admin/teacher-assignments", {
      token: (await makeStaff("platform_admin")).token,
      body: { teacherId: teacher.id, childId: child.id },
    });
    competency = await Competency.create({
      domain: "character",
      code: "HONESTY",
      name: { ar: "الصدق", en: "Honesty" },
    });

    const { code } = await ok(`/children/${child.id}/child-login`, { token: parent.token });
    ({ token } = await ok("/auth/child-login", { body: { code } }));
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  /** A POST that must succeed. Gives back its answer. */
  async function ok(url, options) {
    const res = await api(url, { method: "POST", ...options });
    assert.ok([200, 201].includes(res.status), `${url}: ${res.status} ${JSON.stringify(res.json)}`);
    return res.json;
  }
  // The same two, as the child and under the child's own address
  const send = (part, body) => ok(`/children/${child.id}${part}`, { token, body });
  async function get(part) {
    const res = await api(`/children/${child.id}${part}`, { token });
    assert.equal(res.status, 200, `${part}: ${res.status} ${JSON.stringify(res.json)}`);
    return res.json;
  }
  async function sendAudio(part, fields) {
    const form = new FormData();
    for (const [name, value] of Object.entries(fields)) form.set(name, value);
    form.set("audio", new Blob([Buffer.from("fake audio")], { type: "audio/webm" }), "a.webm");
    const res = await fetch(apiUrl(`/children/${child.id}${part}`), {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    const json = await res.json();
    assert.equal(res.status, 201, JSON.stringify(json));
    return json;
  }
  const joins = (targetId) => AuditEvent.find({ action: "lesson.joined", targetId }).lean();

  it("opens the child's own pages", async () => {
    assert.equal((await get("")).child.id, child.id);
    assert.ok((await get("/today")).plan);
    assert.equal((await get("/growth")).childId, child.id);
    assert.ok((await get("/profile")).profile);
    assert.deepEqual((await get("/tasks")).tasks, []);
  });

  it("shows the picture the parent chose", async () => {
    const picture = await sharp({
      create: { width: 600, height: 600, channels: 3, background: "blue" },
    })
      .jpeg()
      .toBuffer();
    const form = new FormData();
    form.append("photo", new Blob([picture]), "photo.jpg");
    const url = apiUrl(`/children/${child.id}/photo`);
    const headers = (who) => ({ authorization: `Bearer ${who}` });
    const saved = await fetch(url, { method: "PUT", headers: headers(parent.token), body: form });
    assert.equal(saved.status, 200);

    const seen = await fetch(url, { headers: headers(token) });
    assert.equal(seen.status, 200);
    assert.equal(seen.headers.get("content-type"), "image/webp");
  });

  it("recites a whole surah in a Quran session", async () => {
    // Today's lesson: the whole of Al-Ikhlas
    await QuranLesson.create({
      familyId: parent.familyId,
      childId: child.id,
      level: "beginner",
      surah: 112,
      fromAyah: 1,
      toAyah: 4,
      status: "waiting",
    });
    let { session } = await send("/quran-sessions", { surah: 112 });
    assert.equal((await get("/quran-sessions/current")).session.id, session.id);
    for (let ayah = 1; ayah <= 4; ayah += 1) {
      const { attempt } = await sendAudio("/recitation-attempts", {
        clientAttemptId: `ayah-${ayah}`,
        surah: "112",
        ayah: String(ayah),
        level: "beginner",
      });
      ({ session } = await send(`/quran-sessions/${session.id}/attempts`, {
        attemptId: attempt._id,
      }));
    }
    assert.equal(session.status, "completed");
    assert.equal((await get("/rewards")).rewards.xp.total, 60);

    // Saved under the right child and family, and the AI service is told neither
    const attempts = await QuranAttempt.find().lean();
    assert.equal(attempts.length, 4);
    for (const attempt of attempts) {
      assert.equal(String(attempt.childId), child.id);
      assert.equal(String(attempt.familyId), parent.familyId);
    }
    assert.ok(!JSON.stringify(aiCalls).includes(child.id));
    assert.equal((await get("/profile")).profile.attemptCount, 4);
  });

  it("finishes a story, gets its task and says how it felt", async () => {
    const content = (type, extra = {}) =>
      Content.create({
        title: `A ${type}`,
        type,
        ageBand: "9-11", // createChild makes a nine-year-old
        language: "ar",
        domain: "character",
        level: 1,
        estimatedMinutes: 5,
        competencies: [competency._id],
        createdBy: newId(),
        status: "published",
        ...extra,
      });
    const story = await content("story");
    const task = await content("task", { reviewedBy: newId(), approvedAt: new Date() });
    await StoryTask.create({
      storyId: story._id,
      taskId: task._id,
      outcomes: ["The child can explain why telling the truth matters"],
      createdBy: newId(),
      status: "published",
    });

    const mine = `?childId=${child.id}`;
    const list = await api(`/content${mine}&type=story`, { token });
    assert.deepEqual(
      list.json.items.map((item) => item._id),
      [String(story._id)],
    );
    assert.equal((await api(`/content/${story._id}${mine}`, { token })).status, 200);
    assert.equal((await api(`/stories/${story._id}/task${mine}`, { token })).status, 200);

    assert.equal((await send(`/stories/${story._id}/complete`)).created, true);
    const [given] = (await get("/tasks")).tasks;
    assert.equal(given.task.id, String(task._id));
    const { reflection } = await send(`/tasks/${given.id}/reflect`, { choice: "proud" });
    assert.equal(reflection.choice, "proud");
  });

  it("does a letter, a word and a meaning in Arabic", async () => {
    assert.ok((await get("/arabic/items?stage=letters")).items.length > 0);
    const letter = await send("/arabic/letters/L-BA/complete", { clientAttemptId: "l" });
    assert.equal(letter.attempt.correct, true);
    const word = await sendAudio("/arabic/words/W-QALAM/attempts", { clientAttemptId: "w" });
    assert.equal(word.attempt.correct, true);
    const meaning = await send("/arabic/meanings/M-BAYT/answer", {
      clientAttemptId: "m",
      choice: "a",
    });
    assert.equal(meaning.attempt.correct, true);
    await get("/arabic/progress");
  });

  it("takes a placement test", async () => {
    for (const track of ["arabic", "quran"]) {
      const { res } = await takeTrack(child.id, track, token);
      assert.equal(res.json.placement?.status, "completed", JSON.stringify(res.json));
    }
    const { tracks } = await get("/placement");
    assert.deepEqual(
      tracks.map(({ status }) => status),
      ["completed", "completed"],
    );
  });

  it("joins the weekly lesson, written down as the child", async () => {
    // A lesson that started within the last 15 minutes. Saved directly: a booking starts on the half
    // hour, and the test must not depend on the time it runs.
    const now = new Date();
    const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
    const start = Math.floor(minute / 15) * 15;
    const assignment = await TeacherAssignment.findOne({ childId: child.id });
    const booking = await Booking.create({
      familyId: parent.familyId,
      childId: child.id,
      teacherId: teacher.id,
      assignmentId: assignment._id,
      weekday: now.getUTCDay(),
      start,
      minutes: 30,
      timeZone: "UTC",
      meetingUrl: "https://meet.google.com/abc-defg-hij",
      parentNote: "Shy at first",
      bookedBy: parent.userId,
    });

    const [seen] = (await get("/bookings")).bookings;
    // What the parent wrote about the child is not for them
    assert.equal(seen.parentNote, null);
    assert.equal(seen.hasMeetingLink, true);
    const { room } = await send(`/bookings/${booking._id}/room`);
    assert.equal(room.url, booking.meetingUrl);

    const [join, ...more] = await joins(booking._id);
    assert.equal(more.length, 0);
    assert.deepEqual([join.actorRole, String(join.actorId)], ["child", parent.userId]);
  });

  it("joins a group session once the parent took a seat", async () => {
    const startsAt = new Date(Date.now() + 2 * 24 * 60 * MINUTE);
    const { session } = await ok("/teacher/group-sessions", {
      token: teacher.token,
      body: {
        title: "Together",
        meetingUrl: "https://meet.google.com/tog-ethe-rrr",
        subject: "quran",
        startsAt: startsAt.toISOString(),
        minutes: 30,
        seats: 3,
      },
    });
    const url = "https://meet.google.com/xyz-abcd-efg";
    const saved = await api(`/teacher/group-sessions/${session.id}/meeting-link`, {
      method: "PUT",
      token: teacher.token,
      body: { url },
    });
    assert.equal(saved.status, 200);
    await ok(`/children/${child.id}/group-sessions/${session.id}/enroll`, { token: parent.token });
    // Its time comes: moved directly, because the dates of a session never change
    const soon = new Date(Date.now() + 5 * MINUTE);
    await GroupSession.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(session.id) },
      { $set: { startsAt: soon, endsAt: new Date(soon.getTime() + 30 * MINUTE) } },
    );

    assert.equal((await get("/group-sessions")).sessions[0].enrolled, true);
    assert.equal((await send(`/group-sessions/${session.id}/room`)).room.url, url);
    assert.equal((await joins(session.id))[0].actorRole, "child");
  });

  it("was never refused on the way, and changed nothing of the parent's", async () => {
    assert.equal(await AuditEvent.countDocuments({ action: "access.denied" }), 0);
    assert.equal((await Child.findById(child.id)).status, "active");
    assert.equal((await api("/families/me", { token: parent.token })).status, 200);
  });
});
