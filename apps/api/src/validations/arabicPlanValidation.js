import { z } from "zod";
import { MIN_PLAN_ITEMS } from "../arabic/arabicPlan.js";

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
