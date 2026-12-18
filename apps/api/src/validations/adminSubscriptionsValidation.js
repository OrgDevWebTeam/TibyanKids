import { z } from "zod";
import { ACCOUNT_TYPES } from "../billing/accountTypes.js";

// POST /admin/subscriptions/search. The limit keeps the list from being a way to export everybody.
export const searchSubscriptionsSchema = z.strictObject({
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((text) => text || undefined),
  type: z.enum(ACCOUNT_TYPES).optional(),
  page: z.number().int().min(1).max(100000).default(1),
  limit: z.number().int().min(1).max(50).default(8),
});
