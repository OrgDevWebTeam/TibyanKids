import { z } from "zod";
import { BILLING_LIMITS, CANCEL_REASONS } from "../models/BillingAccount.js";
import { CYCLES, MINUTES_STEP, PLANETS, PLAN_KEY, PLAN_LIMITS } from "../services/planLines.js";
import { LANGUAGES } from "../../../shared/constants.js";
import { countryCode, oneOf, text, whole } from "../../../shared/validationHelpers.js";

const minutes = whole("Minutes", MINUTES_STEP, PLAN_LIMITS.minutes[1]).multipleOf(MINUTES_STEP);
const PICKS = ["children", "planets", "oneToOne", "groupSessions", "teacherReview", "levelUp"];

// The choice only. A price is never taken from the request, and what is sold now is checked with it
// (src/features/billing/services/plans.js). A custom plan has all the picks, for each child. Without any of them it is
// the family's own one from before there were picks, to be paid again.
export const planChoice = z
  .object({
    key: text("Plan").regex(PLAN_KEY, "There is no such plan"),
    cycle: oneOf("Cycle", Object.keys(CYCLES)),
    children: whole("Children", ...PLAN_LIMITS.children).optional(),
    // The planets that are picked, with the minutes a day on each
    planets: z
      .strictObject(Object.fromEntries(PLANETS.map((planet) => [planet, minutes.optional()])))
      .optional(),
    oneToOne: whole("One-to-one sessions", ...PLAN_LIMITS.oneToOne).optional(),
    groupSessions: whole("Group sessions", ...PLAN_LIMITS.groupSessions).optional(),
    teacherReview: z.boolean().optional(),
    levelUp: z.boolean().optional(),
  })
  .strict()
  .superRefine((plan, ctx) => {
    const given = PICKS.filter((field) => plan[field] !== undefined);
    const custom = plan.key === "custom";
    if (!given.length) return;
    for (const field of custom ? PICKS.filter((pick) => !given.includes(pick)) : given) {
      ctx.addIssue({
        code: "custom",
        path: [field],
        message: custom ? "Is required for the custom plan" : "Only for the custom plan",
      });
    }
    const nothing =
      !Object.keys(plan.planets ?? {}).length && !plan.oneToOne && !plan.groupSessions;
    if (custom && nothing)
      ctx.addIssue({ code: "custom", path: ["planets"], message: "Pick a planet or a session" });
  });

/** A coupon's code: written in capitals, whatever was typed. */
export const couponCode = text("Coupon")
  .trim()
  .toUpperCase()
  .min(PLAN_LIMITS.couponCode[0])
  .max(PLAN_LIMITS.couponCode[1])
  .regex(/^[A-Z0-9-]+$/, "A coupon has letters, numbers and dashes");

export const quoteSchema = z.object({ plan: planChoice, coupon: couponCode.optional() }).strict();

export const couponSchema = z.object({ coupon: couponCode }).strict();

export const changeSchema = z
  .object({
    plan: planChoice,
    coupon: couponCode.optional(),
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

export const addMethodSchema = z
  .object({
    language: oneOf("Language", LANGUAGES),
    type: oneOf("Type", ["paypal", "card"]).default("paypal"),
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

/** A required text up to this length. */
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
