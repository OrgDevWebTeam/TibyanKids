import { z } from "zod";
import { MAX_PLAN_DAYS } from "../services/quranPlan.js";

// The plan's days, in order. planProblem checks that the ayat exist, fit in a day and come once.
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
