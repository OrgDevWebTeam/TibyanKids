// The teacher's profile picture (FE-08): the teacher saves and deletes it, and only the parent of a
// child they teach now can see it.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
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
import TeacherProfile from "../../../src/features/teaching/models/TeacherProfile.js";
import User from "../../../src/features/accounts/models/User.js";

describe("the teacher's profile picture", () => {
  let folder;
  let picture;
  let admin;
  let teacher;
  let otherTeacher;
  let parent;
  let child;
  let assignment;

  before(async () => {
    // A temporary folder, set before the app starts, so tests never touch apps/api/uploads
    folder = await mkdtemp(path.join(tmpdir(), "teacher-photos-"));
    process.env.UPLOAD_DIR = folder;
    await startTestApp();
    await TeacherProfile.init();
    picture = await sharp({ create: { width: 900, height: 700, channels: 3, background: "blue" } })
      .jpeg()
      .toBuffer();
    admin = await makeStaff("platform_admin");
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  beforeEach(async () => {
    await rm(folder, { recursive: true, force: true });
    await TeacherProfile.deleteMany({});
    teacher = await makeStaff("teacher");
    otherTeacher = await makeStaff("teacher");
    parent = await registerParent();
    child = await activeChild(parent);
    const res = await api("/admin/teacher-assignments", {
      method: "POST",
      token: admin.token,
      body: { teacherId: teacher.id, childId: child.id },
    });
    assert.equal(res.status, 201);
    assignment = res.json.assignment;
  });

  const consent = (owner, of, status) =>
    api("/consents", {
      method: "POST",
      token: owner.token,
      body: { childId: of.id, status, policyVersion: "v1" },
    });
  async function activeChild(owner) {
    const made = await createChild(owner.token);
    assert.equal((await consent(owner, made, "granted")).status, 201);
    return made;
  }

  // The names of the saved files. A folder that does not exist yet has none.
  const savedFiles = () => readdir(folder).catch(() => []);

  const call = (route, { method = "GET", token, bytes } = {}) => {
    let body;
    if (bytes) {
      body = new FormData();
      body.append("photo", new Blob([bytes]), "photo.jpg");
    }
    return fetch(apiUrl(route), { method, body, headers: { Authorization: `Bearer ${token}` } });
  };
  const mine = (method, { who = teacher, bytes } = {}) =>
    call("/teacher/profile/photo", { method, token: who.token, bytes });
  const asParent = ({ who = parent, of = child, teacherId = teacher.id } = {}) =>
    call(`/children/${of.id}/teachers/${teacherId}/photo`, { token: who.token });
  const upload = async () => assert.equal((await mine("PUT", { bytes: picture })).status, 200);

  it("saves the picture, small and as WebP, for the teacher and the child's parent", async () => {
    await upload();
    for (const res of [await mine("GET"), await asParent()]) {
      assert.equal(res.status, 200);
      assert.equal(res.headers.get("content-type"), "image/webp");
      const { format, width, height } = await sharp(
        Buffer.from(await res.arrayBuffer()),
      ).metadata();
      assert.deepEqual({ format, width, height }, { format: "webp", width: 512, height: 512 });
    }
  });

  it("says hasPhoto everywhere the teacher is shown, and never the file name", async () => {
    const shown = async () => {
      const own = await api("/teacher/profile", { token: teacher.token });
      const list = await api(`/children/${child.id}/teachers`, { token: parent.token });
      const about = await api(`/children/${child.id}/teachers/${teacher.id}/profile`, {
        token: parent.token,
      });
      const [file] = await savedFiles();
      for (const { json } of [own, list, about]) {
        assert.ok(!JSON.stringify(json).includes("photoKey"));
        if (file) assert.ok(!JSON.stringify(json).includes(file));
      }
      return [own.json.profile, list.json.teachers[0], about.json.teacher].map((t) => t.hasPhoto);
    };
    assert.deepEqual(await shown(), [false, false, false]);
    await upload();
    assert.deepEqual(await shown(), [true, true, true]);
    await mine("DELETE");
    assert.deepEqual(await shown(), [false, false, false]);
  });

  it("does not count as saving the profile, and saving the profile keeps it", async () => {
    await upload();
    const before = (await api("/teacher/profile", { token: teacher.token })).json.profile;
    assert.equal(before.updatedAt, null);
    assert.equal(before.name, "teacher");

    const saved = await api("/teacher/profile", {
      method: "PUT",
      token: teacher.token,
      body: { name: "Ahmad Saleh", subjects: ["quran"] },
    });
    assert.equal(saved.status, 200);
    assert.equal(saved.json.profile.hasPhoto, true);
    assert.ok(saved.json.profile.updatedAt);
    assert.equal((await mine("GET")).status, 200);
  });

  it("keeps one file when the picture is replaced, and none when it is deleted", async () => {
    await upload();
    const [first] = await savedFiles();
    await upload();
    const files = await savedFiles();
    assert.equal(files.length, 1);
    assert.notEqual(files[0], first);

    assert.equal((await mine("DELETE")).status, 204);
    assert.deepEqual(await savedFiles(), []);
    assert.equal((await mine("GET")).status, 404);
    assert.equal((await asParent()).status, 404);
    assert.equal((await mine("DELETE")).status, 204);
  });

  it("refuses a file that is not a picture and keeps the old one", async () => {
    await upload();
    const files = await savedFiles();
    assert.equal((await mine("PUT", { bytes: Buffer.from("<svg></svg>") })).status, 400);
    assert.equal((await mine("PUT")).status, 400);
    assert.deepEqual(await savedFiles(), files);
  });

  it("only changes the teacher's own picture, and only for teachers", async () => {
    await upload();
    assert.equal((await mine("GET", { who: otherTeacher })).status, 404);
    assert.equal((await mine("DELETE", { who: otherTeacher })).status, 204);
    assert.equal((await mine("GET")).status, 200);
    for (const who of [parent, admin]) {
      assert.equal((await mine("PUT", { who, bytes: picture })).status, 403);
    }
  });

  it("is hidden from other families, and for teachers who are not the child's", async () => {
    await upload();
    const stranger = await registerParent();
    const strangersChild = await activeChild(stranger);
    assert.equal((await asParent({ who: stranger })).status, 404);
    assert.equal((await asParent({ who: stranger, of: strangersChild })).status, 404);
    assert.equal((await mine("PUT", { who: otherTeacher, bytes: picture })).status, 200);
    assert.equal((await asParent({ teacherId: otherTeacher.id })).status, 404);
    assert.equal((await asParent({ teacherId: "not-an-id" })).status, 404);
  });

  it("is gone for the parent without consent, or once the teacher is suspended", async () => {
    await upload();
    await User.updateOne({ _id: teacher.id }, { $set: { status: "suspended" } });
    assert.equal((await asParent()).status, 404);
    await User.updateOne({ _id: teacher.id }, { $set: { status: "active" } });
    assert.equal((await asParent()).status, 200);
    await consent(parent, child, "withdrawn");
    assert.equal((await asParent()).status, 403);
  });

  it("is gone for the parent once the assignment ends", async () => {
    await upload();
    const ended = await api(`/admin/teacher-assignments/${assignment.id}/end`, {
      method: "PATCH",
      token: admin.token,
    });
    assert.equal(ended.status, 200);
    assert.equal((await asParent()).status, 404);
  });
});
