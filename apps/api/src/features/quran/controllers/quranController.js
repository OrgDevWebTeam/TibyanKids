// The app's ayat for the Quran practice screen (BE-01, FR-QUR-009): the 25 prototype ayat and the
// surahs the content admin uploaded (src/features/quran/services/referenceAyat.js)
import config from "../../../shared/settings/env.js";
import ReferenceRecitation from "../models/ReferenceRecitation.js";
import AppError from "../../../shared/AppError.js";
import { AYAT, findAyah } from "../services/referenceAyat.js";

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

function ayahFromUrl(req) {
  const found = findAyah(req.params.surah, req.params.ayah);
  if (!found) throw new AppError(404, "This ayah is not in the app");
  return found;
}

export function listAyat(req, res) {
  res.status(200).json({ status: "success", count: AYAT.length, ayat: AYAT.map(summary) });
}

export function getAyah(req, res) {
  const found = ayahFromUrl(req);
  res.status(200).json({
    status: "success",
    ayah: { ...summary(found), words: found.words, audioUrl: audioUrl(found) },
  });
}

/**
 * An ayah of the app, or one with an uploaded file of a surah not complete yet (the content admin
 * listens to it before the surah joins the app); else a 404.
 */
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

// The reference recitation of one ayah. No sign-in: an <audio> element cannot send one, and the
// file holds no family data. Only the file names from the data and the uploads can be served,
// never a name from the request.
export async function playReferenceAudio(req, res, next) {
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
