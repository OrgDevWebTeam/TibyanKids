import { z } from "zod";
import { MAX_DAY_ITEMS, MAX_PLAN_DAYS } from "../arabic/arabicPlan.js";

// PUT /content/planets/:planet/order: surah numbers or content ids, each once, in order
export const planetOrderSchema = z
  .object({
    items: z
      .array(z.string().regex(/^(\d{1,3}|[0-9a-f]{24})$/))
      .min(1)
      .max(2000)
      .refine((items) => new Set(items).size === items.length, "Each item only once"),
  })
  .strict();

// PUT /content/arabic-plans/:level: the plan's days, in order, each the codes of its items. That
// they are the level's own items, each once, is checked by planProblem (src/arabic/arabicPlan.js).
const planDay = z
  .array(z.string().regex(/^[LWS]-[A-Z0-9-]{1,40}$/))
  .min(1)
  .max(MAX_DAY_ITEMS);

export const arabicPlanSchema = z
  .object({ days: z.array(planDay).min(1).max(MAX_PLAN_DAYS) })
  .strict();
