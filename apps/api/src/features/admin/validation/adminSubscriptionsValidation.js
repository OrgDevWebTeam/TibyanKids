import { z } from "zod";
import { FREE } from "../../billing/services/accountTypes.js";
import { LINE_RULES, PLANETS, PLAN_KEY, PLAN_LIMITS } from "../../billing/services/planLines.js";
import { whole } from "../../../shared/validationHelpers.js";
import { planChoice } from "../../billing/validation/subscriptionValidation.js";

// POST /admin/subscriptions/search. The limit keeps the list from being a way to export everybody.
export const searchSubscriptionsSchema = z.strictObject({
  search: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((text) => text || undefined),
  type: z.union([z.literal(FREE), z.string().regex(PLAN_KEY)]).optional(),
  page: z.number().int().min(1).max(100000).default(1),
  limit: z.number().int().min(1).max(50).default(8),
});

// The plan as the admin saw it (seenOf in the controller), so nobody else's change is overwritten
const seen = z.string().min(1).max(200);
const password = z.string().min(1).max(72);

export const previewPlanSchema = z.strictObject({
  plan: planChoice,
  months: whole("Free months", 0, 24),
  seen,
});
export const setPlanSchema = previewPlanSchema.extend({ password });

export const cancelPlanSchema = z.strictObject({
  when: z.enum(["now", "period_end"]),
  seen,
  password,
});

/** A whole number inside the plan's limits. */
const limit = (label, name) => whole(label, ...PLAN_LIMITS[name]);
/** A text in both languages. */
const words = (name) => {
  const [min, max] = PLAN_LIMITS[name];
  const one = z.string().trim().min(min).max(max);
  return z.strictObject({ en: one, ar: one });
};
/** Whether nothing is in the list twice. */
const unique = (list) => new Set(list).size === list.length;
/** The English name in small letters. */
const lower = (label) => label.en.toLowerCase();

/** null: no limit. */
const most = (label, name) => limit(label, name).nullable();
const rate = limit("Price", "rateCents");

/** What every plan has, the free one too. */
const written = {
  name: words("name"),
  tagline: words("tagline"),
  hidden: z.boolean(),
  limits: z.strictObject({
    children: most("Children", "children"),
    oneToOne: most("One-to-one sessions", "oneToOne"),
    groupSessions: most("Group sessions", "groupSessions"),
    minutes: z.strictObject(
      Object.fromEntries(PLANETS.map((planet) => [planet, most("Minutes", "minutes")])),
    ),
    levelUp: z.boolean(),
    teacherReview: z.boolean(),
    placementTest: z.boolean(),
  }),
  items: z
    .array(
      z.strictObject({
        label: words("label"),
        count: most("Number", "count"),
        // The limit the number comes from; null: the number is only text
        rule: z.enum(LINE_RULES).nullable(),
      }),
    )
    .max(PLAN_LIMITS.items[1])
    .refine((items) => unique(items.map((item) => lower(item.label))), "Each line once"),
};
const offer = z.strictObject({
  // null: a new plan. The API makes its key
  key: z.string().regex(PLAN_KEY).nullable(),
  monthlyCents: limit("Price", "monthlyCents"),
  discount: limit("Discount", "discount"),
  ...written,
});

// POST /admin/plans: always all the values, over the version the admin saw
export const savePlansSchema = z.strictObject({
  version: z.number().int().min(0),
  values: z
    .strictObject({
      // It has no price: it always costs nothing
      free: z.strictObject(written),
      plans: z
        .array(offer)
        .max(PLAN_LIMITS.plans[1])
        .refine((plans) => unique(plans.map((plan) => lower(plan.name))), "Each name once")
        .refine((plans) => unique(plans.flatMap((plan) => plan.key ?? [])), "Each plan once"),
      custom: z.strictObject({
        name: words("name"),
        childCents: rate,
        planets: z.strictObject(
          Object.fromEntries(
            PLANETS.map((planet) => [
              planet,
              z.strictObject({ planetCents: rate, minutesCents: rate }),
            ]),
          ),
        ),
        oneToOneCents: rate,
        groupCents: rate,
        reviewCents: rate,
        levelUpCents: rate,
        maxChildren: limit("Children", "children"),
        maxOneToOne: limit("One-to-one sessions", "oneToOne"),
        maxGroup: limit("Group sessions", "groupSessions"),
        maxMinutes: limit("Minutes", "customMinutes"),
        hidden: z.boolean(),
      }),
      discounts: z.strictObject({
        six_months: limit("Discount", "discount"),
        yearly: limit("Discount", "discount"),
      }),
    })
    .refine(({ free, plans }) => !plans.some((plan) => lower(plan.name) === lower(free.name)), {
      path: ["plans"],
      message: "Each name once",
    })
    .refine(({ plans, custom }) => [...plans, custom].some((plan) => !plan.hidden), {
      path: ["plans"],
      message: "At least one plan must be sold",
    }),
  password,
});
