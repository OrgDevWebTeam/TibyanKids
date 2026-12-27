// The surahs the content admin uploaded the reciter's recitation of (features/quran/models/ReferenceRecitation.js).
// A surah joins the app's ayat (src/features/quran/services/referenceAyat.js) once every one of its ayat has a
// checked file. The list is read when the API starts and again every minute, so every copy of the
// API sees a surah another one finished.
import ReferenceRecitation from "../models/ReferenceRecitation.js";
import { isBundled, quranSurah, setUploadedAyat, uploadedAyat } from "./referenceAyat.js";

const REFRESH_MS = 60 * 1000;

/** The uploaded recitations, by surah: only the surahs whose every ayah has one. */
export function completeSurahs(recitations) {
  const bySurah = new Map();
  for (const recitation of recitations) {
    bySurah.set(recitation.surah, [...(bySurah.get(recitation.surah) ?? []), recitation]);
  }
  return [...bySurah].filter(
    ([surah, list]) => !isBundled(surah) && list.length === quranSurah(surah)?.ayahs.length,
  );
}

/** Reads the uploaded recitations and gives the app the surahs that are complete. */
export async function loadUploadedSurahs() {
  const recitations = await ReferenceRecitation.find().sort({ surah: 1, ayah: 1 }).lean();
  setUploadedAyat(completeSurahs(recitations).flatMap(([, list]) => uploadedAyat(list)));
}

/** Loads them now, then every minute. */
export async function startReferenceUploads() {
  await loadUploadedSurahs();
  setInterval(() => {
    loadUploadedSurahs().catch((error) => console.error("Reference surahs:", error.message));
  }, REFRESH_MS).unref();
}
