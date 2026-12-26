import { z } from "zod";

export const mailSettingsSchema = z.strictObject({
  version: z.number().int().min(0),
  // The address emails are sent from. Its domain must be verified at Resend
  from: z.email().trim().toLowerCase().max(200),
  // null: the one that is used now stays
  apiKey: z
    .string()
    .trim()
    .regex(/^re_[\w-]{8,200}$/, "This is not a Resend key")
    .nullable(),
  password: z.string().min(1).max(72),
});
