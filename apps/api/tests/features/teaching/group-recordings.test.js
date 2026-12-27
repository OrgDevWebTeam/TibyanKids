// The video of a group session: its teacher must upload it once the session is over, and only the
// parents of the children who were in it, and the platform admins, can watch it.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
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
const folder = await mkdtemp(path.join(tmpdir(), "group-videos-"));
process.env.SESSION_VIDEO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
process.env.SESSION_VIDEO_DIR = folder;
const { default: GroupEnrollment } =
  await import("../../../src/features/teaching/models/GroupEnrollment.js");
const { default: GroupRecording } =
  await import("../../../src/features/teaching/models/GroupRecording.js");
const { default: GroupSession } =
  await import("../../../src/features/teaching/models/GroupSession.js");
const { default: AuditEvent } = await import("../../../src/shared/models/AuditEvent.js");
const { default: User } = await import("../../../src/features/accounts/models/User.js");
const { deleteExpiredRecordings } =
  await import("../../../src/features/teaching/controllers/sessionRecordingController.js");
const { removeChildFiles } =
  await import("../../../src/features/accounts/services/deleteChildData.js");

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const LINK = "https://meet.google.com/abc-defg-hij";

describe("group session recordings", () => {
  let admin;
  let teacher;
  let inIt;
  let outside;
  let session;
  const video = randomBytes(1.5 * 1024 * 1024);

  before(async () => {
    await startTestApp();
    admin = await makeStaff("platform_admin");
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  /** A parent with one child, assigned to the teacher. */
  async function makeFamily() {
    const parent = await registerParent();
    const child = await createChild(parent.token);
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
    return { parent, child };
  }
  const create = (extra = {}) =>
    api("/teacher/group-sessions", {
      method: "POST",
      token: teacher.token,
      body: {
        title: "Tajweed together",
        subject: "quran",
        startsAt: new Date(Date.now() + 2 * DAY).toISOString(),
        minutes: 45,
        seats: 4,
        meetingUrl: LINK,
        ...extra,
      },
    });
  // No route can move a session in time
  const finish = async () => {
    const startsAt = new Date(Date.now() - DAY);
    const moved = await GroupSession.collection.updateOne(
      { title: session.title },
      { $set: { startsAt, endsAt: new Date(startsAt.getTime() + 45 * MINUTE) } },
    );
    assert.equal(moved.modifiedCount, 1);
  };
  const recordingPath = () => `/teacher/group-sessions/${session.id}/recording`;
  async function upload({ token = teacher.token, type = "video/mp4" } = {}) {
    const form = new FormData();
    form.append("video", new Blob([video], { type }), "session.mp4");
    const res = await fetch(apiUrl(recordingPath()), {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    });
    return { status: res.status, json: await res.json().catch(() => ({})) };
  }
  const submit = () =>
    api(`/teacher/group-sessions/${session.id}/submit`, { method: "POST", token: teacher.token });
  const link = ({ parent, child }, token = parent.token) =>
    api(`/children/${child.id}/group-sessions/${session.id}/recording-link`, {
      method: "POST",
      token,
    });
  const watch = (token, headers) =>
    fetch(apiUrl(`/session-videos?token=${encodeURIComponent(token)}`), { headers });
  const past = async () =>
    (await api("/teacher/group-sessions/past", { token: teacher.token })).json.sessions;

  beforeEach(async () => {
    for (const Model of [GroupSession, GroupEnrollment, GroupRecording]) await Model.deleteMany({});
    for (const file of await readdir(folder)) await rm(path.join(folder, file));
    teacher = await makeStaff("teacher");
    inIt = await makeFamily();
    outside = await makeFamily();
    const res = await create();
    assert.equal(res.status, 201, JSON.stringify(res.json));
    session = res.json.session;
    const seat = await api(`/children/${inIt.child.id}/group-sessions/${session.id}/enroll`, {
      method: "POST",
      token: inIt.parent.token,
    });
    assert.equal(seat.status, 201);
  });

  it("is planned with its Google Meet link, which no other session may use", async () => {
    assert.equal(session.meetingUrl, LINK);
    const startsAt = new Date(Date.now() + 5 * DAY).toISOString();
    const taken = await create({ startsAt });
    assert.deepEqual([taken.status, taken.json.error], [409, "link_taken"]);
    const busy = await create({ meetingUrl: "https://meet.google.com/new-link-aaa" });
    assert.deepEqual([busy.status, busy.json.error], [409, "time_taken"]);
    assert.equal((await create({ startsAt, meetingUrl: "https://zoom.us/j/1" })).status, 400);
  });

  it("needs its recording once it is over, until it is submitted", async () => {
    assert.deepEqual(await past(), []);
    assert.equal((await upload()).status, 409);
    await finish();
    const [waiting] = await past();
    assert.deepEqual([waiting.needsRecording, waiting.recording], [true, null]);
    assert.deepEqual(
      waiting.children.map(({ id }) => id),
      [inIt.child.id],
    );

    assert.equal((await upload({ type: "text/plain" })).status, 400);
    assert.equal((await upload({ token: (await makeStaff("teacher")).token })).status, 404);
    assert.equal((await upload()).status, 200);
    const [draft] = await past();
    assert.deepEqual([draft.needsRecording, draft.recording.submitted], [true, false]);
    assert.equal((await link(inIt)).status, 404);

    // A new video replaces the old one
    assert.equal((await upload()).status, 200);
    assert.equal((await readdir(folder)).length, 1);

    const removed = await api(recordingPath(), { method: "DELETE", token: teacher.token });
    assert.equal(removed.status, 204);
    assert.equal((await past())[0].needsRecording, true);
    assert.deepEqual(await readdir(folder), []);

    assert.equal((await submit()).status, 409);
    await upload();
    assert.equal((await submit()).json.recording.submitted, true);
    const [done] = await past();
    assert.deepEqual([done.needsRecording, done.recording.bytes], [false, video.length]);
    const locked = await api(recordingPath(), { method: "DELETE", token: teacher.token });
    assert.deepEqual([(await upload()).status, locked.status], [409, 409]);
  });

  it("asks for no recording when nobody had a seat", async () => {
    await GroupEnrollment.deleteMany({});
    await finish();
    assert.equal((await past())[0].needsRecording, false);
  });

  it("only the parents of the children who were in it can watch it", async () => {
    await finish();
    await upload();
    await submit();
    const seen = await api(`/children/${inIt.child.id}/sessions/past`, {
      token: inIt.parent.token,
    });
    assert.equal(seen.json.sessions[0].hasRecording, true);

    const res = await link(inIt);
    assert.equal(res.status, 201);
    const whole = await watch(res.json.token);
    assert.equal(whole.status, 200);
    assert.ok(Buffer.from(await whole.arrayBuffer()).equals(video));
    const part = await watch(res.json.token, { range: "bytes=10-19" });
    assert.equal(part.status, 206);
    assert.ok(Buffer.from(await part.arrayBuffer()).equals(video.subarray(10, 20)));

    assert.equal((await link(outside)).status, 404);
    assert.equal((await link(inIt, outside.parent.token)).status, 404);
    assert.equal((await link(inIt, teacher.token)).status, 403);

    // Checked again on every request: the seat is gone, so the link stops working
    await GroupEnrollment.deleteMany({ childId: inIt.child.id });
    assert.equal((await watch(res.json.token)).status, 404);
  });

  it("a platform admin watches it from the session, and each time is written down", async () => {
    const watcher = await makeStaff("platform_admin");
    const path = `/admin/sessions/${session.id}`;
    const ask = (token = watcher.token) =>
      api(`${path}/links/recording`, { method: "POST", token });
    const listed = async () =>
      (await api(path, { token: watcher.token })).json.session.recordingAvailable;
    assert.equal((await ask()).status, 409, "not over yet");
    await finish();
    assert.deepEqual([await listed(), (await ask()).status], [false, 404]);
    await upload();
    assert.equal(await listed(), true);

    for (const { token } of [teacher, inIt.parent]) assert.equal((await ask(token)).status, 403);
    const res = await ask();
    assert.equal(res.status, 201);
    const whole = await watch(res.json.token);
    assert.equal(whole.status, 200);
    assert.ok(Buffer.from(await whole.arrayBuffer()).equals(video));
    assert.equal(
      await AuditEvent.countDocuments({ action: "session.link_accessed", actorId: watcher.id }),
      1,
    );

    // Checked again on every request: no longer an admin, or no longer kept
    await User.updateOne({ _id: watcher.id }, { status: "suspended" });
    assert.equal((await watch(res.json.token)).status, 404);
    await User.updateOne({ _id: watcher.id }, { status: "active" });
    await GroupRecording.updateMany({}, { expiresAt: new Date(Date.now() - MINUTE) });
    assert.equal((await watch(res.json.token)).status, 404);
    assert.equal(await listed(), false);
  });

  it("is deleted when it expires, and with any child who was in it", async () => {
    await finish();
    await upload();
    assert.equal(await deleteExpiredRecordings(new Date(Date.now() + 31 * DAY)), 1);
    assert.deepEqual(await readdir(folder), []);

    await upload();
    assert.equal(await removeChildFiles(inIt.child.id), true);
    assert.equal(await GroupRecording.countDocuments(), 0);
    assert.deepEqual(await readdir(folder), []);
    // The teacher is not asked to upload it again
    assert.equal((await past())[0].needsRecording, false);
  });
});
