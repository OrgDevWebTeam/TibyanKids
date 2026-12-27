import { z } from "zod";

/** A date such as 2026-12-01. */
const day = (label) => z.iso.date({ error: `${label} must look like 2026-12-01` });

// ?from=YYYY-MM-DD&to=YYYY-MM-DD, both optional. Text only, so ?from[$gt]= is refused.
export const summaryRangeSchema = z
  .object({ from: day("from").optional(), to: day("to").optional() })
  .strict();

export const weeklyInsightQuerySchema = z
  .object({
    from: day("from").optional(),
    to: day("to").optional(),
  })
  .strict()
  .refine((query) => (query.from === undefined) === (query.to === undefined), {
    message: "Provide both from and to, or neither",
  });

export const weeklyHistoryQuerySchema = z
  .object({
    weeks: z
      .string()
      .regex(/^[1-9]\d*$/)
      .transform(Number)
      .pipe(z.number().int().min(1).max(52))
      .optional(),
  })
  .strict();
