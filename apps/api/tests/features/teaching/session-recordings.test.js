// The video of a one-to-one session: the teacher uploads it once the lesson is over, it is kept
// encrypted, and only the child's parent can watch it, through a link, also part by part (ranges).
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import http from "node:http";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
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

// Set before the app is loaded, because shared/settings/env.js reads them on import
const folder = await mkdtemp(path.join(tmpdir(), "session-videos-"));
process.env.SESSION_VIDEO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.SESSION_VIDEO_DIR = folder;
const { default: Booking } = await import("../../../src/features/teaching/models/Booking.js");
const { default: SessionRecording } =
  await import("../../../src/features/teaching/models/SessionRecording.js");
const { default: TeacherAvailability } =
  await import("../../../src/features/teaching/models/TeacherAvailability.js");
const { sessionVideos } =
  await import("../../../src/features/teaching/controllers/sessionRecordingController.js");
const { deleteExpiredRecordings } =
  await import("../../../src/features/teaching/services/recordingExpiry.js");

const DAY_MS = 24 * 60 * 60 * 1000;
const isoDay = (date) => date.toISOString().slice(0, 10);

describe("session recordings", () => {
  let teacher;
  let parent;
  let otherParent;
  let child;
  let booking;
  let pastDate;
  const video = randomBytes(2.5 * 1024 * 1024);

  before(startTestApp);
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await Booking.deleteMany({});
    await SessionRecording.deleteMany({});
    await TeacherAvailability.deleteMany({});
    for (const file of await readdir(folder)) await rm(path.join(folder, file));
    teacher = await makeStaff("teacher");
    parent = await registerParent();
    otherParent = await registerParent();
    child = await createChild(parent.token);
    const consent = await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    assert.equal(consent.status, 201);

    // A weekly lesson two days ahead, booked a month ago: so it also had a lesson five days ago
    const weekday = (new Date().getUTCDay() + 2) % 7;
    await api("/teacher/availability", {
      method: "PUT",
      token: teacher.token,
      body: { windows: [{ weekday, start: "10:00", end: "12:00" }] },
    });
    const booked = await api(`/children/${child.id}/bookings`, {
      method: "POST",
      token: parent.token,
      body: { teacherId: teacher.id, weekday, start: "10:00" },
    });
    assert.equal(booked.status, 201);
    booking = booked.json.booking;
    const monthAgo = new Date(Date.now() - 30 * DAY_MS);
    await Booking.collection.updateOne(
      { _id: (await Booking.findById(booking.id))._id },
      { $set: { createdAt: monthAgo, acceptedAt: monthAgo } },
    );
    pastDate = isoDay(new Date(Date.now() - 5 * DAY_MS));
  });

  const lessonPath = (date = pastDate) => `/bookings/${booking.id}/lessons/${date}`;

  async function upload({
    date = pastDate,
    token = teacher.token,
    type = "video/mp4",
    bytes = video,
  } = {}) {
    const form = new FormData();
    form.append("video", new Blob([bytes], { type }), "session.mp4");
    const res = await fetch(apiUrl(`/teacher${lessonPath(date)}/recording`), {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  }

  const submit = () =>
    api(`/teacher${lessonPath()}/submit`, { method: "POST", token: teacher.token });
  const link = (who = parent) =>
    api(`/children/${child.id}${lessonPath()}/recording-link`, {
      method: "POST",
      token: who.token,
    });

  it("is uploaded by the teacher after the lesson and kept encrypted", async () => {
    const res = await upload();
    assert.equal(res.status, 200);
    assert.equal(res.json.recording.bytes, video.length);

    const [file] = await readdir(folder);
    const stored = await readFile(path.join(folder, file));
    // Not the video itself: a piece of it is nowhere in the file
    assert.equal(stored.includes(video.subarray(5000, 5064)), false);

    const past = await api("/teacher/lessons/past", { token: teacher.token });
    const lesson = past.json.lessons.find((item) => item.date === pastDate);
    assert.equal(lesson.recording.bytes, video.length);
  });

  it("only for the teacher's own lesson, once it is over, and only a video", async () => {
    const other = await makeStaff("teacher");
    assert.equal((await upload({ token: other.token })).status, 404);
    const future = isoDay(new Date(Date.now() + 2 * DAY_MS));
    assert.equal((await upload({ date: future })).status, 409);
    assert.equal((await upload({ type: "text/plain" })).status, 400);
    assert.equal((await upload({ token: parent.token })).status, 403);
  });

  it("a platform admin watches that date's video, while the child is active", async () => {
    await upload();
    const admin = await makeStaff("platform_admin");
    const ask = (date) =>
      api(`/admin/sessions/${booking.id}_${date}/links/recording`, {
        method: "POST",
        token: admin.token,
      });
    const { items } = (await api("/admin/sessions?state=completed", { token: admin.token })).json;
    assert.deepEqual(
      items.filter((item) => item.recordingAvailable).map((item) => item.id),
      [`${booking.id}_${pastDate}`],
    );
    assert.equal(
      (await ask(items.find((item) => !item.recordingAvailable).id.split("_")[1])).status,
      404,
    );
    const res = await ask(pastDate);
    assert.equal(res.status, 201);
    const url = apiUrl(`/session-videos?token=${encodeURIComponent(res.json.token)}`);
    assert.ok(Buffer.from(await (await fetch(url)).arrayBuffer()).equals(video));

    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "withdrawn", policyVersion: "v1" },
    });
    assert.equal((await fetch(url)).status, 404);
    assert.equal((await ask(pastDate)).status, 404);
  });

  it("is the teacher's draft until they submit it, and locked after that", async () => {
    assert.equal((await submit()).status, 409);
    assert.equal((await upload()).json.recording.submitted, false);
    const seen = async () => {
      const past = await api(`/children/${child.id}/sessions/past`, { token: parent.token });
      return past.json.sessions.find((item) => item.date === pastDate).hasRecording;
    };
    assert.equal(await seen(), false);
    assert.equal((await link()).status, 404);
    // Replaced while it is a draft
    assert.equal((await upload()).status, 200);
    assert.equal((await readdir(folder)).length, 1);

    const sent = await submit();
    assert.equal(sent.status, 200);
    assert.equal(sent.json.recording.submitted, true);
    assert.equal(sent.json.note, null);
    assert.equal(await seen(), true);
    assert.equal((await link()).status, 201);

    const removed = await api(`/teacher${lessonPath()}/recording`, {
      method: "DELETE",
      token: teacher.token,
    });
    for (const refused of [await upload(), removed]) {
      assert.deepEqual([refused.status, refused.json.error], [409, "already_submitted"]);
    }
    assert.equal((await readdir(folder)).length, 1);
  });

  it("the parent sees it in past sessions and watches it, also part by part", async () => {
    await upload();
    await submit();
    const past = await api(`/children/${child.id}/sessions/past`, { token: parent.token });
    const session = past.json.sessions.find((item) => item.date === pastDate);
    assert.equal(session.hasRecording, true);

    const res = await link();
    assert.equal(res.status, 201);
    const url = apiUrl(`/session-videos?token=${encodeURIComponent(res.json.token)}`);

    const whole = await fetch(url);
    assert.equal(whole.status, 200);
    assert.equal(whole.headers.get("accept-ranges"), "bytes");
    assert.ok(Buffer.from(await whole.arrayBuffer()).equals(video));

    // Across the end of the first piece of 1 MiB
    const start = 1024 * 1024 - 10;
    const part = await fetch(url, { headers: { range: `bytes=${start}-${start + 99}` } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get("content-range"), `bytes ${start}-${start + 99}/${video.length}`);
    assert.ok(Buffer.from(await part.arrayBuffer()).equals(video.subarray(start, start + 100)));

    const tail = await fetch(url, { headers: { range: "bytes=-50" } });
    assert.ok(Buffer.from(await tail.arrayBuffer()).equals(video.subarray(-50)));
    assert.equal((await fetch(url, { headers: { range: `bytes=${video.length}-` } })).status, 416);
  });

  it("closes the file when the player leaves in the middle", async (t) => {
    // Far more than the connection can hold, so the server is still waiting to send the rest
    await upload({ bytes: randomBytes(32 * 1024 * 1024) });
    await submit();
    const { json } = await link();

    const open = sessionVideos.open.bind(sessionVideos);
    let closed;
    const fileClosed = new Promise((resolve) => (closed = resolve));
    t.mock.method(sessionVideos, "open", async (key) => {
      const opened = await open(key);
      return {
        ...opened,
        close: async () => {
          await opened.close();
          closed(true);
        },
      };
    });

    await new Promise((resolve, reject) => {
      const url = apiUrl(`/session-videos?token=${encodeURIComponent(json.token)}`);
      const request = http.get(url, (res) => {
        res.on("error", () => {});
        res.once("data", () => {
          res.destroy();
          resolve();
        });
      });
      request.on("error", reject);
    });

    let timer;
    const tooLate = new Promise((resolve) => (timer = setTimeout(resolve, 10_000, false)));
    assert.equal(await Promise.race([fileClosed, tooLate]), true, "the file was left open");
    clearTimeout(timer);
  });

  it("keeps only one file when several uploads replace it at once", async () => {
    await upload();
    const answers = await Promise.all(Array.from({ length: 5 }, () => upload()));
    assert.deepEqual(
      answers.map((res) => res.status),
      [200, 200, 200, 200, 200],
    );
    const kept = await SessionRecording.findOne().select("+storageKey").lean();
    assert.deepEqual(await readdir(folder), [kept.storageKey]);
  });

  it("nobody else can watch it", async () => {
    await upload();
    await submit();
    assert.equal((await link(otherParent)).status, 404);
    assert.equal((await link(teacher)).status, 403);
    assert.equal((await fetch(apiUrl("/session-videos?token=nope"))).status, 404);
  });

  it("the teacher can remove it, and old videos are deleted", async () => {
    await upload();
    const removed = await api(`/teacher${lessonPath()}/recording`, {
      method: "DELETE",
      token: teacher.token,
    });
    assert.equal(removed.status, 204);
    assert.equal((await link()).status, 404);
    assert.deepEqual(await readdir(folder), []);

    await upload();
    const later = new Date(Date.now() + 31 * DAY_MS);
    assert.equal(await deleteExpiredRecordings(later), 1);
    assert.equal(await SessionRecording.countDocuments(), 0);
    assert.deepEqual(await readdir(folder), []);
  });
});
