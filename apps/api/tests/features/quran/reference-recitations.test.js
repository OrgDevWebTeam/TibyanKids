// The content admin uploads the reciter's file of each ayah of a surah
// (docs/contracts/reference-recitations.md): checked by the AI service, kept only when it passed,
// and the surah joins the app's ayat once every ayah has its file. Its own file, because
// REFERENCE_AUDIO_DIR is read once when the API starts.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const folder = mkdtempSync(path.join(tmpdir(), "reference-uploads-"));
process.env.REFERENCE_AUDIO_DIR = folder;
const { startTestApp, stopTestApp, api, apiUrl, makeStaff, registerParent } =
  await import("../../helpers/api.js");
const { default: AuditEvent } = await import("../../../src/shared/models/AuditEvent.js");
const { default: ReferenceRecitation } =
  await import("../../../src/features/quran/models/ReferenceRecitation.js");
const { findAyah, quranSurah, setUploadedAyat } =
  await import("../../../src/features/quran/services/referenceAyat.js");

// Al-Asr (103) has 3 ayat
const wordsOf = (ayah) => quranSurah(103).ayahs[ayah - 1].words;
const passed = (ayah) => ({
  kind: "result",
  check: {
    problem: null,
    durationMs: 3000,
    wordsDiffer: [],
    words: wordsOf(ayah).map(({ position }) => ({
      position,
      startMs: (position - 1) * 300,
      endMs: position * 300,
    })),
  },
});

describe("reference recitations", () => {
  let app;
  let contentAdmin;
  let calls;
  let nextOutcome;

  const upload = (surah, ayah, { token = contentAdmin.token, type = "audio/mpeg", bytes } = {}) => {
    const form = new FormData();
    const content = bytes ?? Buffer.from(`ID3 ${surah}:${ayah}`);
    form.set("audio", new Blob([content], { type }), "ayah.mp3");
    return fetch(apiUrl(`/content/reference-surahs/${surah}/ayat/${ayah}`), {
      method: "PUT",
      headers: { authorization: `Bearer ${token}` },
      body: form,
    }).then(async (res) => ({ status: res.status, json: await res.json() }));
  };

  before(async () => {
    await startTestApp();
    ({ default: app } = await import("../../../src/app.js"));
    app.locals.aiClient = {
      async checkReference(request) {
        calls.push(request);
        return typeof nextOutcome === "function" ? nextOutcome(request) : nextOutcome;
      },
    };
    contentAdmin = await makeStaff("content_admin");
  });
  after(async () => {
    await stopTestApp();
    rmSync(folder, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await ReferenceRecitation.deleteMany({});
    for (const file of readdirSync(folder)) rmSync(path.join(folder, file));
    setUploadedAyat([]);
    calls = [];
    nextOutcome = (request) => passed(request.ayah);
  });

  it("lists every surah with what is uploaded and what is in the app", async () => {
    const res = await api("/content/reference-surahs", { token: contentAdmin.token });
    assert.equal(res.status, 200);
    assert.equal(res.json.surahs.length, 114);
    const asr = res.json.surahs[102];
    assert.deepEqual(
      { ...asr, nameAr: undefined },
      {
        surah: 103,
        nameAr: undefined,
        nameEn: "Al-Asr",
        ayat: 3,
        uploaded: 0,
        bundled: false,
        inApp: false,
      },
    );
    assert.equal(res.json.surahs[0].bundled, true);
    assert.equal(res.json.surahs[0].inApp, true);
  });

  it("is for staff only", async () => {
    const parent = await registerParent();
    assert.equal((await api("/content/reference-surahs", { token: parent.token })).status, 403);
    assert.equal((await upload(103, 1, { token: parent.token })).status, 403);
    assert.equal(calls.length, 0);
  });

  it("keeps a file that passed, with its timings, and adds the surah once complete", async () => {
    const first = await upload(103, 1);
    assert.equal(first.status, 200);
    assert.equal(first.json.surahInApp, false);
    assert.equal(first.json.ayah.hasFile, true);
    assert.deepEqual(first.json.ayah.words, [
      { position: 1, text: wordsOf(1)[0].text, startMs: 0, endMs: 300 },
    ]);
    assert.deepEqual(calls[0].audio.buffer, Buffer.from("ID3 103:1"));
    assert.equal(readFileSync(path.join(folder, "103001.mp3"), "utf8"), "ID3 103:1");
    assert.equal(findAyah(103, 1), undefined);

    // The admin can listen to it before the surah is complete
    const audio = await fetch(apiUrl("/quran/ayat/103/1/audio"));
    assert.equal(audio.status, 200);

    await upload(103, 2);
    const last = await upload(103, 3);
    assert.equal(last.json.surahInApp, true);
    assert.equal(findAyah(103, 3).words[0].endMs, 300);

    const audit = await AuditEvent.findOne({ action: "reference_recitation.uploaded" })
      .sort({ createdAt: 1 })
      .lean();
    assert.equal(audit.meta.field, "103:1");
  });

  it("replaces an ayah's file and timings with a new file that passed", async () => {
    await upload(103, 1);
    nextOutcome = (request) => {
      const outcome = passed(request.ayah);
      outcome.check.words[0].endMs = 250;
      return outcome;
    };
    await upload(103, 1, { bytes: Buffer.from("ID3 again") });
    const kept = await ReferenceRecitation.find({ surah: 103 }).lean();
    assert.equal(kept.length, 1);
    assert.equal(kept[0].words[0].endMs, 250);
    assert.equal(readFileSync(path.join(folder, "103001.mp3"), "utf8"), "ID3 again");
  });

  it("refuses a file whose words differ, and keeps nothing", async () => {
    nextOutcome = {
      kind: "result",
      check: { problem: "WORDS_DIFFER", durationMs: 2000, words: [], wordsDiffer: [2, 3] },
    };
    const res = await upload(103, 2);
    assert.equal(res.status, 422);
    assert.deepEqual(res.json, {
      status: "fail",
      problem: "WORDS_DIFFER",
      wordsDiffer: [2, 3],
      durationMs: 2000,
    });
    assert.equal(await ReferenceRecitation.countDocuments(), 0);
    assert.equal(existsSync(path.join(folder, "103002.mp3")), false);
  });

  it("says so when the checker is down, and keeps nothing", async () => {
    nextOutcome = { kind: "failed", reason: "unreachable" };
    assert.equal((await upload(103, 1)).status, 503);
    assert.equal(await ReferenceRecitation.countDocuments(), 0);
  });

  it("refuses a bundled surah, an unknown ayah or surah, and a file that is not an mp3", async () => {
    assert.equal((await upload(1, 1)).status, 409);
    assert.equal((await upload(103, 4)).status, 404);
    assert.equal((await upload(115, 1)).status, 404);
    assert.equal((await upload(103, 1, { type: "audio/wav" })).status, 415);
    assert.equal(calls.length, 0);
  });

  it("shows a surah's ayat with their words and whether each has a file", async () => {
    await upload(103, 2);
    const res = await api("/content/reference-surahs/103", { token: contentAdmin.token });
    assert.equal(res.status, 200);
    const { ayat } = res.json.surah;
    assert.deepEqual(
      ayat.map((ayah) => ayah.hasFile),
      [false, true, false],
    );
    assert.equal(ayat[0].words[0].startMs, null);
    assert.equal(ayat[1].audioUrl, "/api/v1/quran/ayat/103/2/audio");
    const fatiha = await api("/content/reference-surahs/1", { token: contentAdmin.token });
    assert.equal(fatiha.json.surah.ayat[0].hasFile, true);
  });
});
