import { z } from "zod";

const day = (label) => z.iso.date({ error: `${label} must look like 2026-12-01` });

// ?from=YYYY-MM-DD&to=YYYY-MM-DD, both optional. Text only, so ?from[$gt]= is refused.
export const summaryRangeSchema = z
  .object({ from: day("from").optional(), to: day("to").optional() })
  .strict();
