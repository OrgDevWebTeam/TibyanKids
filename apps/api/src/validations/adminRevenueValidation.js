import { z } from "zod";

export const refundSchema = z.strictObject({
  amountCents: z.number().int().min(1).max(100_000_000),
  // What the admin saw as refunded already: somebody may have refunded a part since
  refundedCents: z.number().int().min(0),
  password: z.string().min(1).max(72),
});
