// The surahs the content admin uploaded join the app's ayat once complete
// (src/features/quran/services/referenceUploads.js, src/features/quran/services/referenceAyat.js), and the AI gets their word timings.
import { describe, it, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createAiClient } from "../../../src/shared/clients/aiClient.js";
import ReferenceRecitation from "../../../src/features/quran/models/ReferenceRecitation.js";
import { planProblem } from "../../../src/features/quran/services/quranPlan.js";
import {
  AYAT,
  appSurahs,
  ayatInSurah,
  findAyah,
  quranSurah,
  setUploadedAyat,
} from "../../../src/features/quran/services/referenceAyat.js";
import { loadUploadedSurahs } from "../../../src/features/quran/services/referenceUploads.js";
import { isAppAyah } from "../../../src/features/quran/validation/recitationValidation.js";
import { connectTestDb, disconnectTestDb } from "../../helpers/db.js";

const by = new mongoose.Types.ObjectId();

// One checked file for each of these ayat of Al-Asr (103), whose words take 500 ms each
const upload = (ayat) =>
  ReferenceRecitation.insertMany(
    ayat.map((ayah) => ({
      surah: 103,
      ayah,
      audioFile: `103${String(ayah).padStart(3, "0")}.mp3`,
      durationMs: 5000,
      words: quranSurah(103).ayahs[ayah - 1].words.map(({ position }) => ({
        position,
        startMs: (position - 1) * 500,
        endMs: position * 500,
      })),
      uploadedBy: by,
    })),
  );

describe("uploaded surahs", () => {
  before(connectTestDb);
  after(async () => {
    setUploadedAyat([]);
    await disconnectTestDb();
  });
  beforeEach(async () => {
    await ReferenceRecitation.deleteMany({});
    setUploadedAyat([]);
  });

  it("has the whole Quran's text, and only the prototype's ayat without uploads", () => {
    assert.equal(quranSurah(103).ayahs.length, 3);
    assert.equal(quranSurah(103).surah_name_en, "Al-Asr");
    assert.equal(AYAT.length, 25);
    assert.deepEqual(appSurahs(), [1, 108, 112, 113, 114]);
    assert.equal(isAppAyah(103, 1), false);
  });

  it("adds a surah once every ayah has a file, with the Quran's text and the files' timings", async () => {
    await upload([1, 2]);
    await loadUploadedSurahs();
    assert.equal(ayatInSurah(103), 0);

    await upload([3]);
    await loadUploadedSurahs();
    assert.equal(ayatInSurah(103), 3);
    assert.deepEqual(appSurahs(), [1, 103, 108, 112, 113, 114]);
    const first = findAyah(103, 1);
    assert.equal(first.surahNameAr, "العصر");
    assert.equal(first.audioFile, "103001.mp3");
    assert.deepEqual(
      first.words.map(({ startMs, endMs }) => [startMs, endMs]),
      [[0, 500]],
    );
    assert.equal(isAppAyah(103, 3), true);
    assert.equal(planProblem([{ surah: 103, fromAyah: 1, toAyah: 3 }]), null);
  });

  it("sends the AI the word timings of an uploaded ayah only", async () => {
    await upload([1, 2, 3]);
    await loadUploadedSurahs();
    const sent = [];
    const fetchFn = async (url, options) => {
      sent.push(Object.fromEntries([...options.body.entries()].filter(([k]) => k !== "audio")));
      return new Response("{}", { status: 500 });
    };
    const client = createAiClient({ baseUrl: "http://ai", timeoutMs: 1000, fetchFn });
    const audio = { buffer: Buffer.from("x"), mimeType: "audio/webm" };
    await client.analyzeRecitation({
      attemptId: "a",
      surah: 103,
      ayah: 2,
      level: "beginner",
      audio,
    });
    await client.analyzeRecitation({ attemptId: "b", surah: 1, ayah: 1, level: "beginner", audio });

    const words = quranSurah(103).ayahs[1].words.length;
    assert.equal(JSON.parse(sent[0].wordTimings).length, words);
    assert.deepEqual(JSON.parse(sent[0].wordTimings)[0], { position: 1, startMs: 0, endMs: 500 });
    assert.equal("wordTimings" in sent[1], false);
  });
});
