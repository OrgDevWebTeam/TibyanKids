import { apiRequest } from "@/shared/api/client";
import type { PlanText } from "./subscriptions";
import {
  PLANETS,
  type Item,
  LINE_RULES,
  type LineRule,
  SWITCHES,
  type PlanOfferValues,
  type PlanValues,
  type PlanSettings,
  RATES,
  DISCOUNTS,
} from "./plan-types";
import { rateOf, limitChanges, freeOffer } from "./plan-draft";

// What the plans cost and give (docs/contracts/admin-plans.md), and changing one parent's plan
// (docs/contracts/admin-subscriptions.md). What is allowed always comes from the API.

const LIMIT_KINDS = {
  children: "children",
  oneToOne: "one_to_one",
  groupSessions: "group_sessions",
} as const;

const SWITCH_KINDS = {
  levelUp: "level_up",
  teacherReview: "review",
  placementTest: "placement",
} as const;

/** What a limit is called on a card, until an admin gives it other words. */
export const limitLabel = (field: LineRule, kinds: PlanSettings["kinds"]) =>
  kinds[LIMIT_KINDS[field]] ?? { en: field, ar: field };

/** The lines of a plan's card, as the API makes them (apps/api/src/features/billing/services/plans.js, linesOfPlan). */
export function cardLines(
  { items, limits }: Pick<PlanOfferValues, "items" | "limits">,
  kinds: PlanSettings["kinds"],
  free = false,
) {
  const lines = LINE_RULES.flatMap((field): Omit<Item, "rule">[] => {
    const count = limits[field];
    const own = items.find((item) => item.rule === field)?.label;
    if (count) return [{ label: own ?? limitLabel(field, kinds), count }];
    if (count === 0 || free) return [];
    const label = own
      ? { en: `${own.en}: unlimited`, ar: `${own.ar}: بلا حدود` }
      : (kinds[`unlimited_${LIMIT_KINDS[field]}`] ?? limitLabel(field, kinds));
    return [{ label, count: null }];
  });
  // One line for the time while it is the same on every planet, else one for each
  const [first, ...others] = PLANETS.map((planet) => limits.minutes[planet]);
  const timeLine = (kind: string, count: number | null | undefined) => {
    const name = count === null ? `unlimited_${kind}` : kind;
    return { label: kinds[name] ?? { en: name, ar: name }, count: count ?? null };
  };
  const time = others.every((other) => other === first)
    ? [timeLine("minutes", first)]
    : PLANETS.map((planet) => timeLine(`minutes_${planet}`, limits.minutes[planet]));
  // What is switched on is said; what is off is not
  const on = SWITCHES.flatMap((name) => {
    const label = kinds[SWITCH_KINDS[name]];
    return limits[name] && label ? [{ label, count: null }] : [];
  });
  return [
    ...lines,
    ...time,
    ...on,
    ...items.filter((item) => !item.rule).map(({ label, count }) => ({ label, count })),
  ].map((item) => ({ ...item, kind: kindOf(item, kinds) }));
}

/** The app's own words for a line, while its label is exactly theirs. */
function kindOf(
  { label, count }: { label: PlanText; count: number | null },
  kinds: PlanSettings["kinds"],
) {
  const [kind] =
    Object.entries(kinds).find(([, own]) => own.en === label.en && own.ar === label.ar) ?? [];
  return kind && /^(review|level_up|placement|unlimited_.*)$/.test(kind) === (count === null)
    ? kind
    : null;
}

/** What is left of a price after a discount, rounded as the API does. */
export const lessPercent = (cents: number, percent: number) =>
  cents - Math.round((cents * percent) / 100);

/** Which plans and values are different, for the summary before the password. */
export function changesOf(before: PlanValues, after: PlanValues) {
  const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
  const old = new Map([freeOffer(before.free), ...before.plans].map((plan) => [plan.key, plan]));
  const kept = new Set(after.plans.map((plan) => plan.key));
  return {
    added: after.plans.filter((plan) => plan.key === null),
    deleted: before.plans.filter((plan) => !kept.has(plan.key)),
    edited: [freeOffer(after.free), ...after.plans].flatMap((to) => {
      const from = old.get(to.key);
      if (!from) return [];
      const fields = (
        ["name", "tagline", "monthlyCents", "discount", "hidden", "items"] as const
      ).filter((field) => differs(from[field], to[field]));
      const limits = limitChanges(from.limits, to.limits);
      return fields.length || limits.length ? [{ from, to, fields, limits }] : [];
    }),
    customName: differs(before.custom.name, after.custom.name),
    customHidden: before.custom.hidden !== after.custom.hidden,
    rates: RATES.filter((name) => rateOf(before.custom, name) !== rateOf(after.custom, name)),
    discounts: DISCOUNTS.filter((name) => before.discounts[name] !== after.discounts[name]),
  };
}

/** Whether anything was changed. */
export const isChanged = ({ customName, customHidden, ...lists }: ReturnType<typeof changesOf>) =>
  customName || customHidden || Object.values(lists).some((list) => list.length > 0);

/** Reads the plans with their limits. */
export const getPlanSettings = (token: string) =>
  apiRequest<PlanSettings>("/api/v1/admin/plans", { token });
