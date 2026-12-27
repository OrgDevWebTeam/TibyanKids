import { z } from "zod";
import { QURAN_REPORT_DETAILS_MAX, QURAN_REPORT_REASONS } from "../models/QuranReport.js";
import { oneOf, text, whole } from "../../../shared/validationHelpers.js";

// POST /teacher/quran-reports: which ayah, what is wrong, and optional details ("other" needs them)
export const quranReportSchema = z
  .object({
    surah: whole("Surah", 1, 114),
    ayah: whole("Ayah", 1, 286),
    reason: oneOf("Reason", QURAN_REPORT_REASONS),
    details: text("Details")
      .trim()
      .max(
        QURAN_REPORT_DETAILS_MAX,
        `Details must be at most ${QURAN_REPORT_DETAILS_MAX} characters`,
      )
      .optional(),
  })
  .strict()
  .refine((body) => body.reason !== "other" || Boolean(body.details), {
    path: ["details"],
    message: "Details are required for other",
  });
