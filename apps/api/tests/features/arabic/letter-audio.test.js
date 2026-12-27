// Ismail's letter recordings, with LETTER_AUDIO_DIR set. Its own file, because the setting is read
// once when the API starts.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = mkdtempSync(path.join(tmpdir(), "letter-audio-"));
process.env.LETTER_AUDIO_DIR = folder;
const { startTestApp, stopTestApp, api, apiUrl, registerParent, createChild } =
  await import("../../helpers/api.js");
const { default: Child } = await import("../../../src/features/children/models/Child.js");

describe("the Arabic planet's letter recordings", () => {
  const sound = Buffer.from("ID3 the sound of ba");

  before(async () => {
    mkdirSync(path.join(folder, "aswat_al_huruf"));
    writeFileSync(path.join(folder, "aswat_al_huruf", "02_baa_sound.mp3"), sound);
    // A file that must never be reachable
    writeFileSync(path.join(folder, "secret.txt"), "secret");
    await startTestApp();
  });
  after(async () => {
    await stopTestApp();
    rmSync(folder, { recursive: true, force: true });
  });

  it("gives each of today's letters its name, its sound and its question's sound", async () => {
    const parent = await registerParent();
    const child = await createChild(parent.token);
    await api("/consents", {
      method: "POST",
      token: parent.token,
      body: { childId: child.id, status: "granted", policyVersion: "v1" },
    });
    await Child.updateOne({ _id: child.id }, { arabicLevel: 0 });
    const { json } = await api(`/children/${child.id}/arabic/today`, { token: parent.token });
    const ba = json.items[1];
    assert.equal(ba.audioUrl, "/api/v1/arabic/letters/L-BA/sound");
    assert.equal(ba.nameAudioUrl, "/api/v1/arabic/letters/L-BA/name");
    assert.equal(ba.questions[0].audioUrl, "/api/v1/arabic/letters/L-BA/sound");
  });

  it("plays a recording without a sign-in, and lets the browser keep it", async () => {
    const res = await fetch(apiUrl("/arabic/letters/L-BA/sound"));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "audio/mpeg");
    assert.equal(res.headers.get("cache-control"), "public, max-age=86400");
    assert.equal(res.headers.get("cross-origin-resource-policy"), "cross-origin");
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), sound);
  });

  it("answers 404, without caching, when a file is missing", async () => {
    const res = await fetch(apiUrl("/arabic/letters/L-BA/name"));
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("cache-control"), "no-store");
  });

  it("serves nothing but the content file's recordings", async () => {
    for (const address of [
      "/arabic/letters/L-BA/other",
      "/arabic/letters/L-NOPE/sound",
      "/arabic/letters/secret.txt/sound",
      "/arabic/letters/..%2Fsecret.txt/sound",
      "/arabic/letters/L-BA/..%2F..%2Fsecret.txt",
    ]) {
      const res = await fetch(apiUrl(address));
      assert.equal(res.status, 404, address);
      assert.notEqual(await res.text(), "secret", address);
    }
  });
});
