// The reciter's recitation of the surahs, for the content admin (docs/contracts/reference-recitations.md):
// every surah of the Quran with how many of its ayat have a checked file, one surah's ayat, and the
// upload of one ayah's file. The AI service checks the file (its words, then their timings); only a
// file that passed is kept, in REFERENCE_AUDIO_DIR, and a surah whose every ayah has one joins the
// app's ayat (src/features/quran/services/referenceUploads.js).
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import config from "../../../shared/settings/env.js";
import ReferenceRecitation from "../models/ReferenceRecitation.js";
import { findAyah, isBundled, quranSurah, ayatInSurah } from "../services/referenceAyat.js";
import { loadUploadedSurahs } from "../services/referenceUploads.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";

const MP3_TYPES = ["audio/mpeg", "audio/mp3"];

/** The surah in the address, or a 404. */
function surahOf(req) {
  const surah = quranSurah(req.params.surah);
  if (!/^\d{1,3}$/.test(req.params.surah) || !surah) throw new AppError(404, "Unknown surah");
  return surah;
}

const fileName = (surah, ayah) =>
  `${String(surah).padStart(3, "0")}${String(ayah).padStart(3, "0")}.mp3`;

const audioUrl = (surah, ayah) =>
  config.referenceAudioDir ? `/api/v1/quran/ayat/${surah}/${ayah}/audio` : null;

/** GET /content/reference-surahs: every surah, with its uploaded ayat and whether it is in the app. */
export async function listReferenceSurahs(req, res) {
  const counts = await ReferenceRecitation.aggregate([
    { $group: { _id: "$surah", uploaded: { $sum: 1 } } },
  ]);
  const uploaded = new Map(counts.map(({ _id, uploaded: count }) => [_id, count]));
  const surahs = [];
  for (let number = 1; number <= 114; number += 1) {
    const surah = quranSurah(number);
    surahs.push({
      surah: number,
      nameAr: surah.surah_name_ar,
      nameEn: surah.surah_name_en,
      ayat: surah.ayahs.length,
      uploaded: isBundled(number) ? surah.ayahs.length : (uploaded.get(number) ?? 0),
      bundled: isBundled(number),
      inApp: ayatInSurah(number) > 0,
    });
  }
  res.status(200).json({ status: "success", surahs });
}

/** One ayah for the content admin: its words, and their timings once it has a file. */
function ayahView(surah, ayah, recitation) {
  const inApp = findAyah(surah.surah_id, ayah.ayah_id);
  const timings = inApp?.words ?? recitation?.words ?? null;
  return {
    ayah: ayah.ayah_id,
    text: ayah.text_uthmani,
    words: ayah.words.map((word, index) => ({
      position: word.position,
      text: word.text,
      startMs: timings?.[index]?.startMs ?? null,
      endMs: timings?.[index]?.endMs ?? null,
    })),
    hasFile: Boolean(timings),
    durationMs: inApp?.durationMs ?? recitation?.durationMs ?? null,
    uploadedAt: recitation?.updatedAt ?? null,
    audioUrl: timings ? audioUrl(surah.surah_id, ayah.ayah_id) : null,
  };
}

/** GET /content/reference-surahs/:surah: the surah's ayat, each with its file's word timings. */
export async function getReferenceSurah(req, res) {
  const surah = surahOf(req);
  const recitations = await ReferenceRecitation.find({ surah: surah.surah_id }).lean();
  const byAyah = new Map(recitations.map((recitation) => [recitation.ayah, recitation]));
  res.status(200).json({
    status: "success",
    surah: {
      surah: surah.surah_id,
      nameAr: surah.surah_name_ar,
      nameEn: surah.surah_name_en,
      bundled: isBundled(surah.surah_id),
      inApp: ayatInSurah(surah.surah_id) > 0,
      ayat: surah.ayahs.map((ayah) => ayahView(surah, ayah, byAyah.get(ayah.ayah_id))),
    },
  });
}

/** Why this upload cannot be checked, or null. */
function uploadProblem(surah, ayahNumber, file) {
  if (!config.referenceAudioDir) return [503, "Set REFERENCE_AUDIO_DIR to keep reciter files"];
  if (isBundled(surah.surah_id)) return [409, "This surah's recitation comes with the app"];
  if (!file) return [400, "Choose the ayah's mp3 file"];
  if (!MP3_TYPES.includes(file.mimetype)) return [415, "The file must be an mp3"];
  if (!(ayahNumber >= 1 && ayahNumber <= surah.ayahs.length)) return [404, "Unknown ayah"];
  return null;
}

/**
 * PUT /content/reference-surahs/:surah/ayat/:ayah: one ayah's mp3. The AI service checks it; a file
 * that passed replaces the ayah's file and its timings. A file that did not pass is a 422 with the
 * reason, and nothing changes.
 */
export async function uploadReferenceAyah(req, res) {
  const surah = surahOf(req);
  const ayahNumber = Number(req.params.ayah);
  const problem = uploadProblem(surah, ayahNumber, req.file);
  if (problem) throw new AppError(...problem);

  const outcome = await req.app.locals.aiClient.checkReference({
    surah: surah.surah_id,
    ayah: ayahNumber,
    audio: { buffer: req.file.buffer, mimeType: req.file.mimetype },
  });
  if (outcome.kind === "failed")
    throw new AppError(503, "The checker is not available. Try again later");
  const { check } = outcome;
  if (check.problem) {
    return res.status(422).json({
      status: "fail",
      problem: check.problem,
      wordsDiffer: check.wordsDiffer ?? [],
      durationMs: check.durationMs,
    });
  }

  const audioFile = fileName(surah.surah_id, ayahNumber);
  await mkdir(config.referenceAudioDir, { recursive: true });
  await writeFile(path.join(config.referenceAudioDir, audioFile), req.file.buffer);
  const recitation = await ReferenceRecitation.findOneAndUpdate(
    { surah: surah.surah_id, ayah: ayahNumber },
    {
      $set: {
        audioFile,
        durationMs: check.durationMs,
        words: check.words,
        uploadedBy: req.user._id,
      },
    },
    { upsert: true, returnDocument: "after", runValidators: true },
  ).lean();
  await recordAudit({
    actor: req.user,
    action: "reference_recitation.uploaded",
    target: { type: "ReferenceRecitation", id: recitation._id },
    meta: { field: `${surah.surah_id}:${ayahNumber}` },
  });
  await loadUploadedSurahs();
  res.status(200).json({
    status: "success",
    ayah: ayahView(surah, surah.ayahs[ayahNumber - 1], recitation),
    surahInApp: ayatInSurah(surah.surah_id) > 0,
  });
}
