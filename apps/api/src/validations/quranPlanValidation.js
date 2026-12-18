import { z } from "zod";

// PUT /content/quran-plans/:level: the surah and the range of its ayat. That they exist is checked
// against the prototype's ayat by planProblem (src/quran/quranPlan.js).
export const quranPlanSchema = z
  .object({
    surah: z.number().int().min(1).max(114),
    fromAyah: z.number().int().min(1).max(286),
    toAyah: z.number().int().min(1).max(286),
  })
  .strict();
