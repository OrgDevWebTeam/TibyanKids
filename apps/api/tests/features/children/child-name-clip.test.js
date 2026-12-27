// The pet's welcome with the child's name (src/shared/storage/childNameClips.js): made in the background,
// kept encrypted in the photo store, made again on a rename, deleted with the child.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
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
} from "../../helpers/api.js";

const CLIP = Buffer.from("RIFF a welcome clip");

describe("a child's name clip", () => {
  // Imported after the settings below: the clip store reads them when it loads
  let Child;
  let makeNameClips;
  let app;
  let folder;
  let parent;
  let child;
  let said;

  before(async () => {
    // A temporary folder and a photo key, set before the app starts
    folder = await mkdtemp(path.join(tmpdir(), "name-clips-"));
    process.env.UPLOAD_DIR = folder;
    process.env.PHOTO_ENCRYPTION_KEY = randomBytes(32).toString("hex");
    await startTestApp();
    ({ default: app } = await import("../../../src/app.js"));
    ({ default: Child } = await import("../../../src/features/children/models/Child.js"));
    ({ makeNameClips } = await import("../../../src/shared/storage/childNameClips.js"));
  });
  after(async () => {
    await stopTestApp();
    await rm(folder, { recursive: true, force: true });
    delete process.env.PHOTO_ENCRYPTION_KEY;
  });

  // A fake voice service that remembers what it said. Off while the child is created, so each
  // test makes the clips itself and can wait for them.
  beforeEach(async () => {
    await rm(folder, { recursive: true, force: true });
    said = [];
    app.locals.voiceClient = null;
    parent = await registerParent();
    child = await createChild(parent.token, { name: "ليلى" });
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    app.locals.voiceClient = {
      async welcome(name, language) {
        said.push({ name, language });
        return CLIP;
      },
    };
  });

  const getClip = (language, token = parent.token) =>
    fetch(apiUrl(`/children/${child.id}/name-clip?language=${language}`), {
      headers: { authorization: `Bearer ${token}` },
    });
  const clipsOf = async (id = child.id) =>
    (await Child.findById(id).select("+nameClips").lean()).nameClips ?? [];

  it("makes a clip only in the letters of the name", async () => {
    await makeNameClips(app.locals.voiceClient, child.id);

    assert.deepEqual(said, [{ name: "ليلى", language: "ar" }]);
    const res = await getClip("ar");
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "audio/wav");
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), CLIP);
    // No English clip for an Arabic name
    assert.equal((await getClip("en")).status, 404);
  });

  it("keeps the clip encrypted", async () => {
    await makeNameClips(app.locals.voiceClient, child.id);
    const [file] = await readdir(folder);

    assert.match(file, /\.bin$/);
    assert.ok(!(await readFile(path.join(folder, file))).includes(CLIP));
  });

  it("makes a missing clip when the planet asks for it, for the next visit", async () => {
    assert.equal((await getClip("ar")).status, 404);
    // The request does not wait for it
    for (let tries = 0; tries < 50 && (await clipsOf()).length === 0; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal((await getClip("ar")).status, 200);
  });

  it("makes a clip for a new child and again after a rename, without the old one", async () => {
    const other = await createChild(parent.token, { name: "Adam" });
    for (let tries = 0; tries < 50 && (await clipsOf(other.id)).length === 0; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.deepEqual(said, [{ name: "Adam", language: "en" }]);

    await api(`/children/${other.id}`, {
      method: "PATCH",
      token: parent.token,
      body: { name: "Yusuf" },
    });
    for (let tries = 0; tries < 50 && (await clipsOf(other.id)).length === 0; tries += 1) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.deepEqual(said.at(-1), { name: "Yusuf", language: "en" });
    assert.equal((await clipsOf(other.id)).length, 1);
    assert.equal((await readdir(folder)).length, 1);
  });

  it("throws away a clip made for a name that changed meanwhile", async () => {
    app.locals.voiceClient = {
      async welcome() {
        await Child.updateOne({ _id: child.id }, { name: "سارة" });
        return CLIP;
      },
    };
    await makeNameClips(app.locals.voiceClient, child.id);

    assert.deepEqual(await clipsOf(), []);
    assert.deepEqual(await readdir(folder), []);
  });

  it("is never in a child's details", async () => {
    await makeNameClips(app.locals.voiceClient, child.id);
    const res = await api(`/children/${child.id}`, { token: parent.token });

    assert.equal(res.json.child.nameClips, undefined);
  });

  it("goes with the child's picture: on archive, on withdrawn consent, on delete", async () => {
    for (const end of ["archive", "withdraw", "delete"]) {
      await makeNameClips(app.locals.voiceClient, child.id);
      assert.equal((await readdir(folder)).length, 1, end);
      if (end === "archive") {
        await api(`/children/${child.id}/archive`, { method: "PATCH", token: parent.token });
      } else if (end === "withdraw") {
        await api("/consents", {
          method: "POST",
          token: parent.token,
          body: { childId: child.id, status: "withdrawn", policyVersion: "v1" },
        });
      } else {
        await api(`/children/${child.id}`, {
          method: "DELETE",
          token: parent.token,
          body: { confirmName: "ليلى" },
        });
      }
      assert.deepEqual(await readdir(folder), [], end);
      // A new child for the next way
      child = await createChild(parent.token, { name: "ليلى" });
      await api("/consents", {
        method: "POST",
        token: parent.token,
        body: { childId: child.id, status: "granted", policyVersion: "v1" },
      });
    }
  });

  it("is shown only for an active child, and only in Arabic or English", async () => {
    await makeNameClips(app.locals.voiceClient, child.id);
    assert.equal((await getClip("fr")).status, 404);
    await Child.updateOne({ _id: child.id }, { status: "pending_consent" });
    assert.equal((await getClip("ar")).status, 404);
  });
});
