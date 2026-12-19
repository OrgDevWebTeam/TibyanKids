import { z } from "zod";
import { BILLING_LIMITS, CANCEL_REASONS } from "../Models/BillingAccount.js";
import { CUSTOM, CYCLES, PLAN_KEYS, TRACKS } from "../billing/plans.js";
import { LANGUAGES } from "../constants/index.js";
import { countryCode, oneOf, text, whole } from "./helpers.js";

// The choice only. A price is never taken from the request (src/billing/plans.js).
const planChoice = z
  .object({
    key: oneOf("Plan", PLAN_KEYS),
    cycle: oneOf("Cycle", Object.keys(CYCLES)),
    tracks: z.array(oneOf("Track", TRACKS)).min(1).max(TRACKS.length).optional(),
    children: whole("Children", 1, CUSTOM.maxChildren).optional(),
    sessions: whole("Live sessions", 0, CUSTOM.maxSessions).optional(),
  })
  .strict()
  .superRefine((plan, ctx) => {
    const fields = ["tracks", "children", "sessions"];
    for (const field of fields) {
      const given = plan[field] !== undefined;
      if (given !== (plan.key === "custom")) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: given ? "Only for the custom plan" : "Is required for the custom plan",
        });
      }
    }
    if (plan.tracks && new Set(plan.tracks).size !== plan.tracks.length) {
      ctx.addIssue({ code: "custom", path: ["tracks"], message: "Each track once" });
    }
  });

export const quoteSchema = z.object({ plan: planChoice }).strict();

export const changeSchema = z
  .object({
    plan: planChoice,
    // One press of the button. The same id never pays twice.
    requestId: z.uuid("Request id must be a UUID"),
    // What the page showed, so nobody pays an amount they did not see
    expectedTodayCents: whole("Expected amount", 0, 10_000_000),
  })
  .strict();

export const cancelSchema = z
  .object({
    reason: oneOf("Reason", CANCEL_REASONS).nullish(),
    details: text("Details")
      .trim()
      .max(BILLING_LIMITS.reason, `Details must be at most ${BILLING_LIMITS.reason} characters`)
      .optional(),
  })
  .strict();

export const pauseSchema = z.object({ months: whole("Months", 1, 3) }).strict();

/** Google Pay and Apple Pay: only the mock has them. */
export const WALLETS = ["google_pay", "apple_pay"];

export const addMethodSchema = z
  .object({
    language: oneOf("Language", LANGUAGES),
    type: oneOf("Type", ["paypal", "card", ...WALLETS]).default("paypal"),
    // What the pretend card shows as. Only with the mock, and never a number: there is no field for it
    testCard: z
      .object({
        brand: oneOf("Brand", ["VISA", "MASTERCARD", "AMEX", "DISCOVER"]),
        last_digits: z.string().regex(/^\d{4}$/, "Last digits must be 4 digits"),
        expiry: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Expiry must be a month"),
      })
      .strict()
      .optional(),
  })
  .strict();

const line = (label, max) =>
  text(label)
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be at most ${max} characters`);

export const detailsSchema = z
  .object({
    name: line("Full name", BILLING_LIMITS.text),
    email: text("Email").trim().pipe(z.email("Email is not valid").max(254)),
    street: line("Street address", BILLING_LIMITS.address),
    city: line("City", BILLING_LIMITS.text),
    country: countryCode("Country"),
  })
  .strict();
