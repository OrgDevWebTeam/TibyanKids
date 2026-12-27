import { z } from "zod";
import config from "../../../shared/settings/env.js";
import { modesFor } from "../../../shared/settings/paypalRules.js";

// PayPal's keys are letters, digits, "-" and "_"
const key = z
  .string()
  .trim()
  .regex(/^[\w-]{20,200}$/, "This is not a PayPal key");

/** Where PayPal sends its messages: our own route, and only over https. */
const webhookUrl = z
  .url({ protocol: /^https$/ })
  .max(500)
  .refine((url) => {
    const { pathname, search, hash, username } = new URL(url);
    return pathname.endsWith("/api/v1/webhooks/paypal") && !search && !hash && !username;
  }, "This is not the address for PayPal's messages");

// Empty is the same as not given
const line = (max) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => value || null);
const company = z.strictObject({
  name: line(150),
  registrationNumber: line(60),
  taxNumber: line(60),
  address: line(300),
  email: z.union([z.literal("").transform(() => null), z.email().max(254)]).nullable(),
});
export const COMPANY_FIELDS = Object.keys(company.shape);

export const checkPaymentsSchema = z.strictObject({
  version: z.number().int().min(0),
  mode: z.enum(modesFor(config.nodeEnv)),
  clientId: key.nullable(),
  // null: the saved one stays
  clientSecret: key.nullable(),
  cards: z.boolean(),
  webhookUrl: webhookUrl.nullable(),
  // Not given: they stay as they are
  company: company.optional(),
  bankAdded: z.boolean().optional(),
});
export const savePaymentsSchema = checkPaymentsSchema.extend({
  password: z.string().min(1).max(72),
});
