import { z } from "zod";
import { MAX_AYAT_PER_LESSON } from "../quran/quranLessons.js";

// PUT /content/quran-plans/:level: the surah, the range of its ayat, and the ayat of a daily lesson
// (the default without it). That the ayat exist is checked against the prototype's ayat by
// planProblem (src/quran/quranPlan.js).
export const quranPlanSchema = z
  .object({
    surah: z.number().int().min(1).max(114),
    fromAyah: z.number().int().min(1).max(286),
    toAyah: z.number().int().min(1).max(286),
    ayatPerLesson: z.number().int().min(1).max(MAX_AYAT_PER_LESSON).optional(),
  })
  .strict();
