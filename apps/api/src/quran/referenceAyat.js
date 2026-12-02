// The 25 prototype ayat (FR-QUR-009): their text, word by word, and when each word is said in the
// reference recitation. Read once from packages/contracts/data, the same files the AI service uses.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { PROTOTYPE_AYAT } from "../validations/recitationValidation.js";

// Found through the package, so it works both in the repository and in the Docker image
const require = createRequire(import.meta.url);
const DATA_DIR = path.join(path.dirname(require.resolve("@tibyan/contracts/package.json")), "data");

const readJson = (file) => JSON.parse(readFileSync(path.join(DATA_DIR, file), "utf8"));

/**
 * Joins the text and the timings into one list, and checks that they agree with each other and
 * with PROTOTYPE_AYAT. Any mismatch stops the API at start, rather than serving wrong words.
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
  const expected = Object.values(PROTOTYPE_AYAT).reduce((sum, count) => sum + count, 0);
  const allKnown = ayat.every(({ surah, ayah }) => ayah <= (PROTOTYPE_AYAT[surah] ?? 0));
  if (ayat.length !== expected || !allKnown) {
    throw new Error("The reference ayat do not match the prototype ayat (PROTOTYPE_AYAT)");
  }
  return ayat;
}

export const AYAT = Object.freeze(
  buildAyat(readJson("reference_quran_text.json"), readJson("reference_word_timings.json")),
);

const BY_KEY = new Map(AYAT.map((ayah) => [`${ayah.surah}:${ayah.ayah}`, ayah]));

/** One ayah, or undefined. The numbers come from the URL, so they are compared as text. */
export const findAyah = (surah, ayah) => BY_KEY.get(`${surah}:${ayah}`);
