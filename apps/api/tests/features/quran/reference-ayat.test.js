import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  startTestApp,
  stopTestApp,
  api,
  apiRaw,
  registerParent,
  makeStaff,
} from "../../helpers/api.js";
import { buildAyat } from "../../../src/features/quran/services/referenceAyat.js";

const DATA = new URL("../../../../../packages/contracts/data/", import.meta.url);
const read = (file) => JSON.parse(readFileSync(new URL(file, DATA), "utf8"));
const surahs = read("reference_quran_text.json");
const timings = read("reference_word_timings.json");

describe("the 25 prototype ayat (BE-01)", () => {
  let token;

  before(async () => {
    await startTestApp();
    ({ token } = await registerParent());
  });
  after(stopTestApp);

  it("lists all 25, in order, with their text and no words or file names", async () => {
    const res = await api("/quran/ayat", { token });
    assert.equal(res.status, 200);
    assert.equal(res.json.count, 25);
    assert.deepEqual(
      res.json.ayat.map((a) => `${a.surah}:${a.ayah}`),
      timings.map((t) => `${t.surah_id}:${t.ayah_id}`),
    );

    const first = res.json.ayat[0];
    assert.equal(first.surahNameEn, "Al-Fatiha");
    assert.equal(first.text, surahs[0].ayahs[0].text_uthmani);
    assert.equal("words" in first, false);
    assert.equal(JSON.stringify(res.json).includes(".mp3"), false);
  });

  it("gives one ayah with every word and its timing, as in the data", async () => {
    for (const timing of timings) {
      const res = await api(`/quran/ayat/${timing.surah_id}/${timing.ayah_id}`, { token });
      assert.equal(res.status, 200);
      const { ayah } = res.json;

      assert.equal(ayah.durationMs, timing.total_duration_ms);
      assert.deepEqual(
        ayah.words,
        timing.words.map((w) => ({
          position: w.position,
          text: w.text,
          startMs: w.start_ms,
          endMs: w.end_ms,
        })),
      );
    }
  });

  it("has no audio while REFERENCE_AUDIO_DIR is not set", async () => {
    const res = await api("/quran/ayat/1/1", { token });
    assert.equal(res.json.ayah.audioUrl, null);

    const audio = await apiRaw("/quran/ayat/1/1/audio");
    assert.equal(audio.status, 404);
  });

  it("answers 404 for an ayah outside the 25, or a strange address", async () => {
    for (const path of [
      "/quran/ayat/1/8",
      "/quran/ayat/2/1",
      "/quran/ayat/01/1",
      "/quran/ayat/x/y",
    ]) {
      assert.equal((await api(path, { token })).status, 404, path);
    }
  });

  it("needs a sign-in for the text, and works for staff too", async () => {
    assert.equal((await api("/quran/ayat")).status, 401);
    assert.equal((await api("/quran/ayat/1/1")).status, 401);

    const teacher = await makeStaff("content_admin");
    assert.equal((await api("/quran/ayat", { token: teacher.token })).status, 200);
  });

  describe("checking the data at start", () => {
    it("accepts the files as they are", () => {
      assert.equal(buildAyat(surahs, timings).length, 25);
    });

    it("refuses timings that do not match the text", () => {
      const copy = () => structuredClone(timings);

      const missing = copy().slice(1);
      assert.throws(() => buildAyat(surahs, missing), /No word timings/);

      const fewerWords = copy();
      fewerWords[0].words.pop();
      assert.throws(() => buildAyat(surahs, fewerWords), /different number of words/);

      const otherWord = copy();
      otherWord[0].words[0].text = "x";
      assert.throws(() => buildAyat(surahs, otherWord), /differs/);

      const badFile = copy();
      badFile[0].audio_file = "../secret.mp3";
      assert.throws(() => buildAyat(surahs, badFile), /audio file name/);

      const extra = copy();
      extra.push({ ...extra[0], surah_id: 2 });
      assert.throws(() => buildAyat(surahs, extra), /unknown ayat/);
    });
  });
});
