import { z } from "zod";
import { MAX_PLAN_DAYS } from "../services/quranPlan.js";

// PUT /content/quran-plans/:level: the plan's days, in order, each a range of ayat of one surah.
// That the ayat exist, fit in a day and come once is checked by planProblem (src/features/quran/services/quranPlan.js).
const planDay = z
  .object({
    surah: z.number().int().min(1).max(114),
    fromAyah: z.number().int().min(1).max(286),
    toAyah: z.number().int().min(1).max(286),
  })
  .strict();

export const quranPlanSchema = z
  .object({ days: z.array(planDay).min(1).max(MAX_PLAN_DAYS) })
  .strict();
