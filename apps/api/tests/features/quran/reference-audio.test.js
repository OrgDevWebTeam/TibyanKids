// The reference recitation, with REFERENCE_AUDIO_DIR set. Its own file, because the setting is read
// once when the API starts.
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = mkdtempSync(path.join(tmpdir(), "reference-audio-"));
process.env.REFERENCE_AUDIO_DIR = folder;
const { startTestApp, stopTestApp, api, apiRaw, apiUrl, registerParent } =
  await import("../../helpers/api.js");

describe("the reference recitation (BE-01)", () => {
  const fakeMp3 = Buffer.from("ID3 fake recitation of 1:1");

  before(async () => {
    writeFileSync(path.join(folder, "001001.mp3"), fakeMp3);
    // A file that must never be reachable
    writeFileSync(path.join(folder, "secret.txt"), "secret");
    await startTestApp();
  });
  after(async () => {
    await stopTestApp();
    rmSync(folder, { recursive: true, force: true });
  });

  it("gives the address of the audio with the ayah", async () => {
    const { token } = await registerParent();
    const res = await api("/quran/ayat/1/1", { token });
    assert.equal(res.json.ayah.audioUrl, "/api/v1/quran/ayat/1/1/audio");
  });

  it("plays the mp3 without a sign-in, and lets the browser keep it", async () => {
    const res = await fetch(apiUrl("/quran/ayat/1/1/audio"));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("content-type"), "audio/mpeg");
    assert.equal(res.headers.get("cache-control"), "public, max-age=86400");
    assert.equal(res.headers.get("cross-origin-resource-policy"), "cross-origin");
    assert.deepEqual(Buffer.from(await res.arrayBuffer()), fakeMp3);
  });

  it("sends part of the file when asked (needed to seek, and by Safari)", async () => {
    const res = await fetch(apiUrl("/quran/ayat/1/1/audio"), { headers: { range: "bytes=0-2" } });
    assert.equal(res.status, 206);
    assert.equal(await res.text(), "ID3");
  });

  it("answers 404, without caching, when a file is missing", async () => {
    const res = await apiRaw("/quran/ayat/1/2/audio");
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("cache-control"), "no-store");
  });

  it("serves nothing but the 25 files", async () => {
    for (const address of [
      "/quran/ayat/1/8/audio",
      "/quran/ayat/secret.txt/1/audio",
      "/quran/ayat/..%2Fsecret.txt/1/audio",
      "/quran/ayat/1/1/audio/../../secret.txt",
    ]) {
      const res = await apiRaw(address);
      // 404, or 401 when the address is cleaned up into a route that needs a sign-in
      assert.ok([401, 404].includes(res.status), `${address}: ${res.status}`);
      assert.equal(res.text.includes("secret"), false, address);
    }
  });
});
