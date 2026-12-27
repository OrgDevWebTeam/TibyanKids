// Messages between a teacher and a parent (FE-08): who may read them, the voice, and its deletion
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, utimes } from "node:fs/promises";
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
import Notification from "../../../src/features/accounts/models/Notification.js";
import TeacherAssignment from "../../../src/features/teaching/models/TeacherAssignment.js";
import TeacherMessage from "../../../src/features/teaching/models/TeacherMessage.js";

const DAY = 24 * 60 * 60 * 1000;
// The start of a WebM file, then something to look for on the disk
const SOUND = Buffer.concat([
  Buffer.from([0x1a, 0x45, 0xdf, 0xa3]),
  Buffer.from("the voice of it"),
]);

describe("teacher messages (FE-08)", () => {
  let folder;
  let removal;
  let admin;
  let teacher;
  let parent;
  let child;

  before(async () => {
    folder = await mkdtemp(path.join(tmpdir(), "voices-"));
    process.env.AUDIO_RETENTION_DAYS = "30";
    process.env.AUDIO_DIR = folder;
    process.env.AUDIO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    process.env.AUDIO_TOKEN_SECRET = randomBytes(32).toString("hex");
    await startTestApp();
    removal = await import("../../../src/shared/storage/recordingRemoval.js");
    admin = await makeStaff("platform_admin");
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await TeacherMessage.deleteMany({});
    await Notification.deleteMany({});
    await rm(folder, { recursive: true, force: true });
    teacher = await makeStaff("teacher");
    ({ parent, child } = await makeFamily());
    await assign(teacher, child);
  });

  const consent = (who, c, status) =>
    api("/consents", {
      method: "POST",
      token: who.token,
      body: { childId: c.id, status, policyVersion: "v1" },
    });
  async function makeFamily() {
    const who = await registerParent();
    const c = await createChild(who.token);
    await consent(who, c, "granted");
    return { parent: who, child: c };
  }
  const assign = (who, c) =>
    api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: who.id, childId: c.id },
    });

  const parentPath = (c = child, t = teacher) => `/children/${c.id}/teachers/${t.id}/messages`;
  const teacherPath = (c = child) => `/teacher/children/${c.id}/messages`;
  const say = (where, who, text) =>
    api(where, { method: "POST", token: who.token, body: { text } });
  const read = async (where, who) => (await api(where, { token: who.token })).json;

  async function sendVoice(where, who, { sound = SOUND, text } = {}) {
    const form = new FormData();
    form.append("audio", new Blob([sound], { type: "audio/webm;codecs=opus" }), "voice.webm");
    if (text) form.append("text", text);
    const res = await fetch(apiUrl(where), {
      method: "POST",
      headers: { authorization: `Bearer ${who.token}` },
      body: form,
    });
    return { status: res.status, json: await res.json() };
  }
  async function play(where, who, id) {
    const res = await fetch(apiUrl(`${where}/${id}/voice`), {
      headers: { authorization: `Bearer ${who.token}` },
    });
    return {
      status: res.status,
      type: res.headers.get("content-type"),
      data: Buffer.from(await res.arrayBuffer()),
    };
  }
  const files = () => readdir(folder).catch(() => []);

  it("goes both ways, and says what is unread", async () => {
    assert.equal((await say(teacherPath(), teacher, " Great work today ")).status, 201);
    let seen = await read(parentPath(), parent);
    assert.equal(seen.unread, 1);
    assert.deepEqual(
      [seen.messages[0].from, seen.messages[0].text],
      ["teacher", "Great work today"],
    );

    const done = await api(`${parentPath()}/read`, {
      method: "PATCH",
      token: parent.token,
      body: { lastMessageId: seen.messages[0].id },
    });
    assert.equal(done.json.read, 1);
    await say(parentPath(), parent, "Thank you");

    seen = await read(teacherPath(), teacher);
    assert.deepEqual(
      seen.messages.map((message) => message.text),
      ["Thank you", "Great work today"],
    );
    assert.equal(seen.unread, 1);
    assert.ok(seen.messages[1].readAt);
    // One's own messages are never one's own unread
    assert.equal((await read(parentPath(), parent)).unread, 0);
  });

  it("marks only the other side's messages, and only the ones that were seen", async () => {
    const first = (await say(teacherPath(), teacher, "one")).json.message;
    await say(parentPath(), parent, "mine");
    await say(teacherPath(), teacher, "two");
    const body = { lastMessageId: first.id };
    await api(`${parentPath()}/read`, { method: "PATCH", token: parent.token, body });
    assert.equal((await read(parentPath(), parent)).unread, 1);
    assert.equal((await read(teacherPath(), teacher)).unread, 1);
  });

  it("gives a long conversation in pages", async () => {
    for (let i = 0; i < 32; i += 1) {
      await TeacherMessage.create({
        familyId: parent.familyId,
        childId: child.id,
        teacherId: teacher.id,
        from: "teacher",
        text: `m${i}`,
      });
    }
    const first = await read(parentPath(), parent);
    assert.equal(first.messages.length, 30);
    const rest = await read(`${parentPath()}?before=${first.next}`, parent);
    assert.deepEqual(
      rest.messages.map((message) => message.text),
      ["m1", "m0"],
    );
    assert.equal(rest.next, null);
    assert.equal((await api(`${parentPath()}?before[$gt]=1`, { token: parent.token })).status, 200);
    assert.equal((await api(`${parentPath()}?before=x`, { token: parent.token })).status, 400);
  });

  it("is closed to everyone outside the conversation", async () => {
    await say(teacherPath(), teacher, "private");
    const other = await makeFamily();
    const otherTeacher = await makeStaff("teacher");
    await assign(otherTeacher, child);
    await assign(teacher, other.child);

    // Another family, with this child's id, and with their own
    assert.equal((await say(parentPath(), other.parent, "x")).status, 404);
    assert.deepEqual((await read(parentPath(other.child), other.parent)).messages, []);
    // Another teacher of the same child has a conversation of their own
    assert.deepEqual((await read(teacherPath(), otherTeacher)).messages, []);
    // A teacher who is not assigned, on both sides
    const stranger = await makeStaff("teacher");
    assert.equal((await say(teacherPath(), stranger, "x")).status, 404);
    assert.equal((await say(parentPath(child, stranger), parent, "x")).status, 404);
    // The wrong role, and no login
    assert.equal((await say(teacherPath(), parent, "x")).status, 403);
    assert.equal((await say(parentPath(), admin, "x")).status, 403);
    assert.equal((await api(parentPath())).status, 401);
  });

  it("is closed to the child's own login", async () => {
    const { code } = (
      await api(`/children/${child.id}/child-login`, { method: "POST", token: parent.token })
    ).json;
    const { token } = (await api("/auth/child-login", { method: "POST", body: { code } })).json;
    assert.equal((await api(parentPath(), { token })).status, 403);
    assert.equal((await say(parentPath(), { token }, "x")).status, 403);
  });

  it("stops when the assignment ends or consent is withdrawn", async () => {
    await TeacherAssignment.updateOne({ childId: child.id }, { status: "ended" });
    assert.equal((await say(teacherPath(), teacher, "x")).status, 404);
    assert.equal((await say(parentPath(), parent, "x")).status, 404);
    await TeacherAssignment.updateOne({ childId: child.id }, { status: "active" });
    await consent(parent, child, "withdrawn");
    assert.equal((await say(teacherPath(), teacher, "x")).status, 404);
    assert.equal((await say(parentPath(), parent, "x")).status, 403);
  });

  it("tells the other side once, without the text", async () => {
    await say(teacherPath(), teacher, "something private");
    await say(teacherPath(), teacher, "and more");
    await say(parentPath(), parent, "an answer");
    const notices = await Notification.find({}).lean();
    assert.deepEqual(notices.map((notice) => [notice.type, String(notice.userId)]).sort(), [
      ["parent_message", teacher.id],
      ["teacher_message", parent.userId],
    ]);
    assert.doesNotMatch(JSON.stringify(notices), /private|answer/);
    assert.equal(String(notices[0].teacherId), teacher.id);
  });

  it("sends no notice to a parent who turned teacher notes off", async () => {
    await api("/families/me/notifications", {
      method: "PATCH",
      token: parent.token,
      body: { teacherNotes: false },
    });
    assert.equal((await say(teacherPath(), teacher, "hello")).status, 201);
    assert.equal(await Notification.countDocuments({ userId: parent.userId }), 0);
    assert.equal((await read(parentPath(), parent)).unread, 1);
  });

  it("refuses an empty, long or odd message", async () => {
    for (const body of [
      {},
      { text: "  " },
      { text: "a".repeat(1001) },
      { text: { $ne: "" } },
      { text: "x", from: "teacher" },
    ]) {
      const res = await api(parentPath(), { method: "POST", token: parent.token, body });
      assert.equal(res.status, 400, JSON.stringify(body));
    }
  });

  it("carries a voice, which is stored encrypted and played only inside the conversation", async () => {
    const sent = await sendVoice(teacherPath(), teacher, { text: "Listen" });
    assert.equal(sent.status, 201, JSON.stringify(sent.json));
    const { id, voice } = sent.json.message;
    assert.deepEqual([voice.available, voice.contentType], [true, "audio/webm"]);
    assert.doesNotMatch(JSON.stringify(sent.json), /storageKey|sha256/);

    const heard = await play(parentPath(), parent, id);
    assert.deepEqual([heard.status, heard.type], [200, "audio/webm"]);
    assert.deepEqual(heard.data, SOUND);
    assert.equal((await play(teacherPath(), teacher, id)).status, 200);

    const [file] = await files();
    assert.equal((await readFile(path.join(folder, file))).includes("the voice"), false);

    const otherTeacher = await makeStaff("teacher");
    await assign(otherTeacher, child);
    assert.equal((await play(teacherPath(), otherTeacher, id)).status, 404);
    assert.equal((await play(parentPath(child, otherTeacher), parent, id)).status, 404);
    const other = await makeFamily();
    assert.equal((await play(parentPath(), other.parent, id)).status, 404);
  });

  it("refuses a file that is not a sound, whatever it is called", async () => {
    const sound = Buffer.from("<html><script>alert(1)</script></html>");
    assert.equal((await sendVoice(parentPath(), parent, { sound })).status, 400);
    const tooBig = Buffer.concat([SOUND, Buffer.alloc(5 * 1024 * 1024)]);
    assert.equal((await sendVoice(parentPath(), parent, { sound: tooBig })).status, 413);
    assert.deepEqual(await files(), []);
  });

  it("deletes a voice on its date and keeps the message", async () => {
    const { id } = (await sendVoice(teacherPath(), teacher, { text: "Listen" })).json.message;
    const past = new Date(Date.now() - 1000);
    await TeacherMessage.updateOne({ _id: id }, { "voice.expiresAt": past });
    assert.equal((await play(parentPath(), parent, id)).status, 404);

    await removal.cleanUpRecordings();
    assert.deepEqual(await files(), []);
    const [message] = (await read(parentPath(), parent)).messages;
    assert.deepEqual([message.text, message.voice.available], ["Listen", false]);
  });

  it("is not taken for a lost file by the cleanup", async () => {
    const { id } = (await sendVoice(teacherPath(), teacher)).json.message;
    const [file] = await files();
    const old = new Date(Date.now() - 40 * DAY);
    await utimes(path.join(folder, file), old, old);
    await removal.cleanUpRecordings();
    assert.equal((await play(parentPath(), parent, id)).status, 200);
  });

  it("deletes the voices when consent is withdrawn, and everything with the child", async () => {
    await sendVoice(teacherPath(), teacher);
    await consent(parent, child, "withdrawn");
    assert.deepEqual(await files(), []);
    await consent(parent, child, "granted");

    await sendVoice(parentPath(), parent);
    const res = await api(`/children/${child.id}`, {
      method: "DELETE",
      token: parent.token,
      body: { confirmName: "Sara" },
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await files(), []);
    assert.equal(await TeacherMessage.countDocuments({ childId: child.id }), 0);
  });

  it("is in the family's export, without the name of the file", async () => {
    await sendVoice(teacherPath(), teacher, { text: "Listen" });
    const { data } = (await api("/families/me/export", { token: parent.token })).json;
    assert.equal(data.TeacherMessage[0].text, "Listen");
    assert.doesNotMatch(JSON.stringify(data.TeacherMessage), /storageKey|sha256/);
  });

  it("limits how many messages one account sends", async () => {
    const statuses = [];
    for (let i = 0; i < 31; i += 1) statuses.push((await say(parentPath(), parent, "x")).status);
    assert.deepEqual([statuses[29], statuses[30]], [201, 429]);
    assert.equal((await say(teacherPath(), teacher, "x")).status, 201);
  });
});

describe("voice message files", () => {
  it("are known by their first bytes", async () => {
    const { audioTypeOf } = await import("../../../src/shared/storage/audioType.js");
    const bytes = (start) => Buffer.concat([Buffer.from(start, "latin1"), Buffer.alloc(12)]);
    for (const [start, type] of [
      ["\x1a\x45\xdf\xa3", "audio/webm"],
      ["OggS", "audio/ogg"],
      ["RIFF0000WAVE", "audio/wav"],
      ["RIFF0000WEBP", null],
      ["\0\0\0\x20ftypM4A ", "audio/mp4"],
      ["ID3", "audio/mpeg"],
      ["\xff\xfb", "audio/mpeg"],
      ["\xff\xf1", "audio/aac"],
      ["\xff\xd8\xff\xe0", null], // a JPEG
      ["\x89PNG", null],
      ["<html>", null],
    ]) {
      assert.equal(audioTypeOf(bytes(start)), type, JSON.stringify(start));
    }
    assert.equal(audioTypeOf(Buffer.from("OggS")), null);
  });
});
