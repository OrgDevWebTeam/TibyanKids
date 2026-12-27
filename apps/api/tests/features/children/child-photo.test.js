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
} from "../../helpers/api.js";

describe("a child's profile picture", () => {
  let folder;
  let picture;
  let parent;
  let child;

  before(async () => {
    // A temporary folder, set before the app starts, so tests never touch apps/api/uploads
    folder = await mkdtemp(path.join(tmpdir(), "child-photos-"));
    process.env.UPLOAD_DIR = folder;
    await startTestApp();
    picture = await sharp({ create: { width: 900, height: 700, channels: 3, background: "blue" } })
      .jpeg()
      .toBuffer();
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
  });

  // Every test starts with a new parent, a child with consent, and an empty folder
  beforeEach(async () => {
    await rm(folder, { recursive: true, force: true });
    parent = await registerParent();
    child = await createChild(parent.token);
    await consent("granted");
  });

  const consent = (status) =>
    api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status, policyVersion: "v1" },
    });

  // The names of the saved files. A folder that does not exist yet has none.
  const savedFiles = () => readdir(folder).catch(() => []);

  const photo = (method, { token = parent.token, bytes } = {}) => {
    let body;
    if (bytes) {
      body = new FormData();
      body.append("photo", new Blob([bytes]), "photo.jpg");
    }
    return fetch(apiUrl(`/children/${child.id}/photo`), {
      method,
      body,
      headers: { authorization: `Bearer ${token}` },
    });
  };
  const upload = (bytes = picture) => photo("PUT", { bytes });

  it("saves the picture and gives it back, small and as WebP", async () => {
    assert.equal((await upload()).status, 200);

    const res = await photo("GET");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "image/webp");
    assert.equal(res.headers.get("cache-control"), "no-store");
    const info = await sharp(Buffer.from(await res.arrayBuffer())).metadata();
    assert.deepEqual([info.width, info.height], [512, 512]);
  });

  it("keeps one file when the picture is replaced", async () => {
    await upload();
    const [first] = await savedFiles();

    assert.equal((await upload()).status, 200);
    const files = await savedFiles();
    assert.equal(files.length, 1);
    assert.notEqual(files[0], first);
  });

  it("refuses a file that is not a picture and keeps the old one", async () => {
    await upload();
    const before = await savedFiles();

    assert.equal((await upload(Buffer.from("not a picture"))).status, 400);
    assert.deepEqual(await savedFiles(), before);
  });

  it("needs consent to upload", async () => {
    await consent("withdrawn");

    assert.equal((await upload()).status, 403);
    assert.deepEqual(await savedFiles(), []);
  });

  it("hides the picture from another family", async () => {
    await upload();
    const other = await registerParent();

    for (const method of ["GET", "PUT", "DELETE"]) {
      const bytes = method === "PUT" ? picture : undefined;
      const res = await photo(method, { token: other.token, bytes });
      assert.equal(res.status, 404, method);
    }
    assert.equal((await savedFiles()).length, 1);
  });

  it("returns hasPhoto false before uploading a picture", async () => {
    const one = await api(`/children/${child.id}`, {
      token: parent.token,
    });
    const all = await api("/children", {
      token: parent.token,
    });

    assert.equal(one.status, 200);
    assert.equal(all.status, 200);
    assert.equal(one.json.child.hasPhoto, false);
    assert.equal(all.json.children[0].hasPhoto, false);
  });

  it("returns hasPhoto true after uploading a picture", async () => {
    assert.equal((await upload()).status, 200);

    const one = await api(`/children/${child.id}`, {
      token: parent.token,
    });
    const all = await api("/children", {
      token: parent.token,
    });

    assert.equal(one.status, 200);
    assert.equal(all.status, 200);
    assert.equal(one.json.child.hasPhoto, true);
    assert.equal(all.json.children[0].hasPhoto, true);
  });

  it("preserves hasPhoto when updating the child profile", async () => {
    assert.equal((await upload()).status, 200);

    const res = await api(`/children/${child.id}`, {
      method: "PATCH",
      token: parent.token,
      body: { nickname: "Star" },
    });

    assert.equal(res.status, 200);
    assert.equal(res.json.child.hasPhoto, true);
    assert.equal("photoKey" in res.json.child, false);
  });

  it("returns hasPhoto false after deleting the picture", async () => {
    assert.equal((await upload()).status, 200);
    assert.equal((await photo("DELETE")).status, 204);

    const one = await api(`/children/${child.id}`, {
      token: parent.token,
    });
    const all = await api("/children", {
      token: parent.token,
    });

    assert.equal(one.status, 200);
    assert.equal(all.status, 200);
    assert.equal(one.json.child.hasPhoto, false);
    assert.equal(all.json.children[0].hasPhoto, false);
  });

  it("does not allow parents to set hasPhoto directly", async () => {
    const res = await api(`/children/${child.id}`, {
      method: "PATCH",
      token: parent.token,
      body: { hasPhoto: true },
    });

    assert.equal(res.status, 400);
  });

  it("never shows or accepts the file name", async () => {
    await upload();

    const one = await api(`/children/${child.id}`, { token: parent.token });
    const all = await api("/children", { token: parent.token });
    assert.equal(JSON.stringify([one.json, all.json]).includes("photoKey"), false);

    const res = await api(`/children/${child.id}`, {
      method: "PATCH",
      token: parent.token,
      body: { photoKey: "mine.webp" },
    });
    assert.equal(res.status, 400);
  });

  it("lets the parent delete it, more than once", async () => {
    await upload();

    assert.equal((await photo("DELETE")).status, 204);
    assert.deepEqual(await savedFiles(), []);
    assert.equal((await photo("GET")).status, 404);
    assert.equal((await photo("DELETE")).status, 204);
  });

  it("deletes it when consent is withdrawn", async () => {
    await upload();

    assert.equal((await consent("withdrawn")).status, 201);
    assert.deepEqual(await savedFiles(), []);
    assert.equal((await photo("GET")).status, 404);

    const one = await api(`/children/${child.id}`, {
      token: parent.token,
    });
    const all = await api("/children", {
      token: parent.token,
    });

    assert.equal(one.status, 200);
    assert.equal(all.status, 200);
    assert.equal(one.json.child.hasPhoto, false);
    assert.equal(all.json.children[0].hasPhoto, false);
  });

  it("preserves the selected avatar when consent is withdrawn", async () => {
    const selected = await api(`/children/${child.id}`, {
      method: "PATCH",
      token: parent.token,
      body: { avatarId: "girl-34" },
    });

    assert.equal(selected.status, 200);
    assert.equal(selected.json.child.avatarId, "girl-34");

    assert.equal((await upload()).status, 200);
    assert.equal((await consent("withdrawn")).status, 201);

    assert.deepEqual(await savedFiles(), []);
    assert.equal((await photo("GET")).status, 404);

    const res = await api(`/children/${child.id}`, {
      token: parent.token,
    });

    assert.equal(res.status, 200);
    assert.equal(res.json.child.avatarId, "girl-34");

    const updated = await api(`/children/${child.id}`, {
      method: "PATCH",
      token: parent.token,
      body: { avatarId: "girl-38" },
    });

    assert.equal(updated.status, 200);
    assert.equal(updated.json.child.avatarId, "girl-38");
  });

  it("deletes it when the child is archived", async () => {
    await upload();

    const res = await api(`/children/${child.id}/archive`, {
      method: "PATCH",
      token: parent.token,
    });
    assert.equal(res.status, 200);
    assert.deepEqual(await savedFiles(), []);
  });
});
