import { z } from "zod";
import { COUPON_UNITS, HOLDER } from "../../billing/models/Coupon.js";
import { PLAN_KEY, PLAN_LIMITS } from "../../billing/services/planLines.js";
import { whole } from "../../../shared/validationHelpers.js";
import { couponCode } from "../../billing/validation/subscriptionValidation.js";

const password = z.string().min(1).max(72);

/** A list of plans, each once. */
const planList = (key) =>
  z
    .array(z.string().regex(key))
    .max(PLAN_LIMITS.plans[1] + 2)
    .refine((plans) => new Set(plans).size === plans.length, "Each plan once");

// POST /admin/coupons
export const createCouponSchema = z.strictObject({
  code: couponCode,
  percent: whole("Percent", ...PLAN_LIMITS.couponPercent),
  // Empty: all plans
  plans: planList(PLAN_KEY),
  // Who can use it, by the plan they have now. Empty: every family
  holders: planList(HOLDER),
  // A day in the platform's time zone; null: now
  startsOn: z.iso.date().nullable(),
  // null: it has no end
  duration: z
    .strictObject({
      count: whole("Duration", ...PLAN_LIMITS.couponDuration),
      unit: z.enum(COUPON_UNITS),
    })
    .nullable(),
  // null: any number
  maxFamilies: whole("Families", ...PLAN_LIMITS.couponFamilies).nullable(),
  password,
});

/** Turning off, turning on and deleting: the address says it all. */
export const couponActionSchema = z.strictObject({ password });
