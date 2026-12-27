import { z } from "zod";
import { RECITATION_LEVELS } from "@tibyan/contracts";
import { ayatInSurah } from "../services/referenceAyat.js";
import { oneOf, text } from "../../../shared/validationHelpers.js";

/** True for an ayah of the app: the 25 prototype ayat and the surahs the content admin uploaded. */
export function isAppAyah(surah, ayah) {
  return ayah >= 1 && ayah <= ayatInSurah(surah);
}

// Multipart form fields arrive as text, so the numbers are converted first
const number = (label) =>
  z.coerce
    .number({ error: `${label} must be a number` })
    .int(`${label} must be a whole number`)
    .min(1, `${label} must be 1 or more`);

export const recitationAttemptSchema = z
  .object({
    // Made by the app for each recording, so a repeated upload is the same attempt (VAL-010)
    clientAttemptId: text("clientAttemptId")
      .trim()
      .min(1, "clientAttemptId is required")
      .max(64, "clientAttemptId is too long"),
    surah: number("surah"),
    ayah: number("ayah"),
    // Until the session engine decides it, the app sends the level (decides what stops the child)
    level: oneOf("level", RECITATION_LEVELS),
    // The running Quran session: an unclear recording counts in it (the retry limit)
    sessionId: text("sessionId").trim().max(64, "sessionId is too long").optional(),
  })
  .refine((fields) => isAppAyah(fields.surah, fields.ayah), {
    message: "Not one of the app's ayat",
    path: ["ayah"],
  });

// POST /children/:id/quran-sessions (BE-02): a surah of the app
export const startSessionSchema = z
  .object({
    surah: z
      .number({ error: "Surah must be a number" })
      .int("Surah must be a whole number")
      .refine((surah) => ayatInSurah(surah) > 0, { message: "This surah is not in the app" }),
  })
  .strict();

// POST /children/:id/quran-sessions/:sessionId/attempts: a saved attempt of the child
export const countAttemptSchema = z
  .object({
    attemptId: z
      .string({ error: "Attempt id must be text" })
      .regex(/^[0-9a-fA-F]{24}$/, "Attempt id is not valid"),
  })
  .strict();
