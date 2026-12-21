import { z } from "zod";
import { MIN_PLAN_ITEMS } from "../arabic/arabicPlan.js";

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

// PUT /content/arabic-plans/:level: the codes of the items, in order. That they are the level's own
// items, each once, is checked by planProblem (src/arabic/arabicPlan.js).
export const arabicPlanSchema = z
  .object({
    items: z
      .array(z.string().regex(/^[LWS]-[A-Z0-9-]{1,40}$/))
      .min(MIN_PLAN_ITEMS)
      .max(100),
  })
  .strict();
