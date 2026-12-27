// The app's ayat for the Quran practice screen (BE-01, FR-QUR-009): the 25 prototype ayat and the
// surahs the content admin uploaded (src/features/quran/services/referenceAyat.js)
import config from "../../../shared/settings/env.js";
import ReferenceRecitation from "../models/ReferenceRecitation.js";
import AppError from "../../../shared/AppError.js";
import { AYAT, findAyah } from "../services/referenceAyat.js";

/** Where the ayah's recitation is, or null when it is off. */
const audioUrl = ({ surah, ayah }) =>
  config.referenceAudioDir ? `/api/v1/quran/ayat/${surah}/${ayah}/audio` : null;

// What the list shows: no words and no file names
const summary = ({ surah, ayah, surahNameAr, surahNameEn, text, durationMs }) => ({
  surah,
  ayah,
  surahNameAr,
  surahNameEn,
  text,
  durationMs,
});

/** The ayah from the address, or 404. */
function ayahFromUrl(req) {
  const found = findAyah(req.params.surah, req.params.ayah);
  if (!found) throw new AppError(404, "This ayah is not in the app");
  return found;
}

/** Every ayah in the app. */
export function listAyat(req, res) {
  res.status(200).json({ status: "success", count: AYAT.length, ayat: AYAT.map(summary) });
}

/** One ayah with its words. */
export function getAyah(req, res) {
  const found = ayahFromUrl(req);
  res.status(200).json({
    status: "success",
    ayah: { ...summary(found), words: found.words, audioUrl: audioUrl(found) },
  });
}

/** An ayah of the app, or one uploaded for a surah that is not complete yet; else 404. */
async function ayahWithFile(req) {
  const found = findAyah(req.params.surah, req.params.ayah);
  if (found) return found;
  const numbers = [req.params.surah, req.params.ayah];
  const uploaded = numbers.every((n) => /^\d{1,3}$/.test(n))
    ? await ReferenceRecitation.findOne({ surah: numbers[0], ayah: numbers[1] }).lean()
    : null;
  if (!uploaded) throw new AppError(404, "This ayah is not in the app");
  return uploaded;
}

/** Plays an ayah's reference recitation. */
export async function playReferenceAudio(req, res, next) {
  // No sign-in: an <audio> element cannot send one. Only file names from our data are served.
  const found = await ayahWithFile(req);
  if (!config.referenceAudioDir) {
    throw new AppError(404, "The reference recitation is not available yet");
  }

  res.sendFile(
    found.audioFile,
    {
      root: config.referenceAudioDir,
      dotfiles: "deny",
      headers: {
        "Content-Type": "audio/mpeg",
        // The same for everyone and never changes, so browsers may keep it for a day
        "Cache-Control": "public, max-age=86400",
        // The web app is on another address in development
        "Cross-Origin-Resource-Policy": "cross-origin",
      },
    },
    (error) => {
      if (!error) return;
      if (error.code === "ENOENT" || error.status === 404) {
        if (!res.headersSent) {
          res.set("Cache-Control", "no-store");
          res.status(404).json({ status: "fail", message: "The recitation file is missing" });
        }
        return;
      }
      next(error);
    },
  );
}
