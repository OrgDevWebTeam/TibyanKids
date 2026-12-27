// The ayat the app has a reference recitation for (AYAT): their text, word by word, and when each
// word is said in the recitation. The 25 prototype ayat (FR-QUR-009) come with the app, read once
// from packages/contracts/data, the same files the AI service uses. The content admin adds whole
// surahs by uploading the reciter's files (src/features/quran/services/referenceUploads.js): their text comes from
// the whole Quran's (quran_text.json, Tanzil), their timings from the upload's check.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

/** The prototype's surahs and their number of ayat, which come with the app. */
export const BUNDLED_AYAT = Object.freeze({ 1: 7, 108: 3, 112: 4, 113: 5, 114: 6 });

// Found through the package, so it works both in the repository and in the Docker image
const require = createRequire(import.meta.url);
const DATA_DIR = path.join(path.dirname(require.resolve("@tibyan/contracts/package.json")), "data");

const readJson = (file) => JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));

/**
 * Joins the text and the timings into one list, and checks that they agree with each other and
 * with BUNDLED_AYAT. Any mismatch stops the API at start, rather than serving wrong words.
 */
export function buildAyat(surahs, timings) {
  const timingByAyah = new Map(timings.map((t) => [`${t.surah_id}:${t.ayah_id}`, t]));
  const ayat = [];

  for (const surah of surahs) {
    for (const ayah of surah.ayahs) {
      const key = `${surah.surah_id}:${ayah.ayah_id}`;
      const timing = timingByAyah.get(key);
      if (!timing) throw new Error(`No word timings for ayah ${key}`);
      if (timing.words.length !== ayah.words.length) {
        throw new Error(`Ayah ${key}: the text and the timings have a different number of words`);
      }
      if (!/^\d{6}\.mp3$/.test(timing.audio_file)) {
        throw new Error(`Ayah ${key}: unexpected audio file name`);
      }

      ayat.push({
        surah: surah.surah_id,
        ayah: ayah.ayah_id,
        surahNameAr: surah.surah_name_ar,
        surahNameEn: surah.surah_name_en,
        text: ayah.text_uthmani,
        durationMs: timing.total_duration_ms,
        audioFile: timing.audio_file,
        words: ayah.words.map((word, i) => {
          const timed = timing.words[i];
          if (timed.position !== word.position || timed.text !== word.text) {
            throw new Error(`Ayah ${key}: word ${word.position} differs between the two files`);
          }
          return {
            position: word.position,
            text: word.text,
            startMs: timed.start_ms,
            endMs: timed.end_ms,
          };
        }),
      });
      timingByAyah.delete(key);
    }
  }

  if (timingByAyah.size > 0) {
    throw new Error(`Word timings for unknown ayat: ${[...timingByAyah.keys()].join(", ")}`);
  }
  const expected = Object.values(BUNDLED_AYAT).reduce((sum, count) => sum + count, 0);
  const allKnown = ayat.every(({ surah, ayah }) => ayah <= (BUNDLED_AYAT[surah] ?? 0));
  if (ayat.length !== expected || !allKnown) {
    throw new Error("The reference ayat do not match the prototype ayat (BUNDLED_AYAT)");
  }
  return ayat;
}

const BUNDLED = Object.freeze(
  buildAyat(readJson("reference_quran_text.json"), readJson("reference_word_timings.json")),
);

/** The whole Quran's text, by surah: its names, and each ayah's text and words. */
const QURAN = new Map(readJson("quran_text.json").surahs.map((surah) => [surah.surah_id, surah]));

/** A surah of the whole Quran ({ surah_id, surah_name_ar, surah_name_en, ayahs }), or undefined. */
export const quranSurah = (surah) => QURAN.get(Number(surah));

/** True for the prototype's surahs, whose recitation comes with the app and cannot be uploaded. */
export const isBundled = (surah) => Number(surah) in BUNDLED_AYAT;

/**
 * An uploaded surah's ayat, as AYAT holds them: the whole Quran's text and the upload's timings.
 * `recitations` are its ReferenceRecitation documents, one for each ayah.
 */
export function uploadedAyat(recitations) {
  return recitations.map((recitation) => {
    const surah = quranSurah(recitation.surah);
    const ayah = surah.ayahs[recitation.ayah - 1];
    return {
      surah: recitation.surah,
      ayah: recitation.ayah,
      surahNameAr: surah.surah_name_ar,
      surahNameEn: surah.surah_name_en,
      text: ayah.text_uthmani,
      durationMs: recitation.durationMs,
      audioFile: recitation.audioFile,
      words: ayah.words.map((word, index) => ({
        position: word.position,
        text: word.text,
        startMs: recitation.words[index].startMs,
        endMs: recitation.words[index].endMs,
      })),
    };
  });
}

const byOrder = (a, b) => a.surah - b.surah || a.ayah - b.ayah;

// AYAT is replaced, never changed, when the uploaded surahs are read again (setUploadedAyat): an
// importer always sees the list of now. BY_KEY and SIZES follow it.
export let AYAT = BUNDLED;
let BY_KEY = new Map();
let SIZES = new Map();

/** The ayat of the app: the bundled ones and these uploaded ones, in surah and ayah order. */
export function setUploadedAyat(uploaded) {
  AYAT = Object.freeze([...BUNDLED, ...uploaded].sort(byOrder));
  BY_KEY = new Map(AYAT.map((ayah) => [`${ayah.surah}:${ayah.ayah}`, ayah]));
  SIZES = new Map();
  for (const { surah } of AYAT) SIZES.set(surah, (SIZES.get(surah) ?? 0) + 1);
}
setUploadedAyat([]);

/** One ayah, or undefined. The numbers come from the URL, so they are compared as text. */
export const findAyah = (surah, ayah) => BY_KEY.get(`${surah}:${ayah}`);

/** How many ayat the surah has in the app (0 for a surah that is not in it). */
export const ayatInSurah = (surah) => SIZES.get(Number(surah)) ?? 0;

/** The app's surahs, in order. */
export const appSurahs = () => [...SIZES.keys()];
