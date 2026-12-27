// A teacher flags the Quran content of an ayah (Figma "Teacher dashboard", 11 · Recitation review).
import AppError from "../../../shared/AppError.js";
import QuranReport from "../models/QuranReport.js";
import { findAyah } from "../services/referenceAyat.js";
import { recordAudit } from "../../../shared/security/audit.js";

const DUPLICATE_KEY = 11000;

/** Saves a report about an ayah. */
export async function reportQuranAyah(req, res) {
  const surah = Number(req.body.surah);
  const ayah = Number(req.body.ayah);
  if (!findAyah(surah, ayah)) throw new AppError(404, "Ayah not found");

  let report;
  try {
    report = await QuranReport.create({
      surah,
      ayah,
      reason: String(req.body.reason),
      details: req.body.details ? String(req.body.details) : "",
      reporterId: req.user._id,
      reporterRole: req.user.role,
    });
  } catch (error) {
    if (error?.code === DUPLICATE_KEY) {
      throw new AppError(409, "You already reported this ayah");
    }
    throw error;
  }
  // The same action as a report on a lesson or story; the target says it is an ayah
  await recordAudit({
    actor: req.user,
    action: "content.reported",
    target: { type: "QuranReport", id: report._id },
    meta: { reason: report.reason },
  });

  res.status(201).json({
    status: "success",
    report: { id: report._id, surah, ayah, reason: report.reason, status: report.status },
  });
}
