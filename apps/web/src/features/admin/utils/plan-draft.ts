import type { PlanText } from "./subscriptions";
import {
  type PlanKey,
  PLANETS,
  type Planet,
  LINE_RULES,
  type LineRule,
  SWITCHES,
  type LimitField,
  type Limits,
  type PlanOfferValues,
  type FreeValues,
  type PlanValues,
  type Range,
  type Limit,
  type PlanSettings,
  PLANET_RATES,
  type PlanetRate,
  FLAT_RATES,
  type FlatRate,
  RATES,
  DISCOUNTS,
  type Rate,
  type Discount,
} from "./plan-types";

// The form: every number is the text a person typed, and each plan and line has an id for the page
export type DraftItem = { id: string; label: PlanText; count: string; rule: LineRule | null };

/** null: no limit. */
export type DraftLimits = Record<LineRule, string | null> &
  Record<(typeof SWITCHES)[number], boolean> & { minutes: Record<Planet, string | null> };

export type DraftPlan = {
  id: string;
  key: PlanKey | null;
  name: PlanText;
  tagline: PlanText;
  price: string;
  discount: string;
  hidden: boolean;
  items: DraftItem[];
  limits: DraftLimits;
};

export type DraftCustom = {
  name: PlanText;
  hidden: boolean;
  rates: Record<Rate, string>;
};

export type PlansDraft = {
  /** Its price is not in the form. */
  free: DraftPlan;
  plans: DraftPlan[];
  custom: DraftCustom;
  discounts: Record<Discount, string>;
};

/** What was typed since the last save, card by card. All of it is saved together. */
export type Edits = {
  plans: Record<string, DraftPlan>;
  /** The ids of the plans that go. */
  deleted: string[];
  custom?: DraftCustom;
  discounts?: PlansDraft["discounts"];
};

/** Whether a price rather than a count. */
export const isMoney = (name: string) => name.endsWith("Cents");

/** A saved number as the admin types it. */
const typed = (name: string, value: number) => String(isMoney(name) ? value / 100 : value);

/** The number for what a person typed, dollars as cents. undefined: not a number it can be. */
export function parsed(name: string, text: string): number | undefined {
  const clean = text.trim();
  if (isMoney(name))
    return /^\d{1,6}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : undefined;
  return /^\d{1,6}$/.test(clean) ? Number(clean) : undefined;
}

const LIMIT_OF: Record<string, Limit> = {
  maxChildren: "children",
  maxOneToOne: "oneToOne",
  maxGroup: "groupSessions",
  maxMinutes: "customMinutes",
  six_months: "discount",
  yearly: "discount",
};

/** The lowest and highest value allowed. */
export const rangeOf = (name: Rate | Discount, limits: PlanSettings["limits"]) =>
  limits[LIMIT_OF[name] ?? "rateCents"];

/** One price of the custom plan. */
export function rateOf(custom: PlanValues["custom"], name: Rate): number {
  const [planet, rate] = name.split(".") as [Planet, PlanetRate | undefined];
  return rate ? custom.planets[planet][rate] : custom[name as FlatRate];
}

const LIMIT_FIELDS: readonly LimitField[] = [
  ...LINE_RULES,
  ...PLANETS.map((planet) => `minutes.${planet}` as const),
  ...SWITCHES,
];

/** The planet of a limit such as "minutes.quran". */
export const planetOf = (field: LimitField) =>
  PLANETS.find((planet) => field === `minutes.${planet}`);

/** One limit of a plan. */
export function limitOf(limits: Limits, field: LimitField): number | boolean | null {
  const planet = planetOf(field);
  return planet ? limits.minutes[planet] : limits[field as Exclude<keyof Limits, "minutes">];
}
/** The limits that differ. */
export const limitChanges = (from: Limits, to: Limits) =>
  LIMIT_FIELDS.filter((field) => limitOf(from, field) !== limitOf(to, field));

/** One value for each planet. */
const eachPlanet = <T>(value: (planet: Planet) => T) =>
  Object.fromEntries(PLANETS.map((planet) => [planet, value(planet)])) as Record<Planet, T>;

/** A number as text; no number stays none. */
const text = (value: number | null) => (value === null ? null : String(value));

/** The limits as the form shows them. */
const draftLimits = (limits: Limits): DraftLimits => ({
  children: text(limits.children),
  oneToOne: text(limits.oneToOne),
  groupSessions: text(limits.groupSessions),
  minutes: eachPlanet((planet) => text(limits.minutes[planet])),
  levelUp: limits.levelUp,
  teacherReview: limits.teacherReview,
  placementTest: limits.placementTest,
});

let made = 0;

/** An id for something not saved yet. */
const newId = () => `new-${++made}`;

/** A new line of a plan. */
export const emptyItem = (): DraftItem => ({
  id: newId(),
  label: { en: "", ar: "" },
  count: "",
  rule: null,
});

/** A new plan. */
export const emptyPlan = (): DraftPlan => ({
  id: newId(),
  key: null,
  name: { en: "", ar: "" },
  tagline: { en: "", ar: "" },
  price: "",
  discount: "0",
  hidden: false,
  items: [],
  limits: {
    children: "1",
    oneToOne: "1",
    groupSessions: "1",
    minutes: eachPlanet(() => null),
    levelUp: true,
    teacherReview: true,
    placementTest: true,
  },
});

const FREE = "free";
/** The free plan as an offer. */
export const freeOffer = (free: FreeValues): PlanOfferValues => ({
  ...free,
  key: FREE,
  monthlyCents: 0,
  discount: 0,
});

/** The saved plans as the form shows them. */
export function toDraft({ free, plans, custom, discounts }: PlanValues): PlansDraft {
  const draftOf = (
    { key, name, tagline, monthlyCents, discount, hidden, items, limits }: PlanOfferValues,
    at = 0,
  ): DraftPlan => ({
    id: key ?? `plan-${at}`,
    key,
    name,
    tagline,
    price: typed("monthlyCents", monthlyCents),
    discount: String(discount),
    hidden,
    limits: draftLimits(limits),
    items: items.map(({ label, count, rule }, i) => ({
      id: `${key}-${i}`,
      label,
      // The number of a line that follows a limit is the limit's
      count: count === null || rule ? "" : String(count),
      rule,
    })),
  });
  return {
    free: draftOf(freeOffer(free)),
    plans: plans.map(draftOf),
    custom: {
      name: custom.name,
      hidden: custom.hidden,
      rates: Object.fromEntries(
        RATES.map((name) => [name, typed(name, rateOf(custom, name))]),
      ) as DraftCustom["rates"],
    },
    discounts: Object.fromEntries(
      DISCOUNTS.map((name) => [name, String(discounts[name])]),
    ) as PlansDraft["discounts"],
  };
}

/** The saved values with what was typed over them. New plans come last. */
export function withEdits(values: PlanValues, edits: Edits): PlansDraft {
  const saved = toDraft(values);
  const edited = (plan: DraftPlan) => edits.plans[plan.id] ?? plan;
  return {
    free: edited(saved.free),
    plans: [
      ...saved.plans.map(edited),
      ...Object.values(edits.plans).filter((plan) => plan.key === null),
    ].filter((plan) => !edits.deleted.includes(plan.id)),
    custom: edits.custom ?? saved.custom,
    discounts: edits.discounts ?? saved.discounts,
  };
}

export const CUSTOM = "custom";

export const NO_EDITS: Edits = { plans: {}, deleted: [] };

export type Problem = "number" | "text" | "twice";

/** Both languages without spaces around them. */
const clean = ({ en, ar }: PlanText): PlanText => ({ en: en.trim(), ar: ar.trim() });

/** The values to save, and what is wrong by the name of its field. */
export function readDraft(draft: PlansDraft, limits: PlanSettings["limits"]) {
  const wrong: Record<string, Problem> = {};
  const number = (field: string, name: string, text: string, [min, max]: Range) => {
    const value = parsed(name, text);
    if (value === undefined || value < min || value > max) wrong[field] = "number";
    return value ?? 0;
  };
  const words = (field: string, text: PlanText, needed = true) => {
    const now = clean(text);
    for (const language of ["en", "ar"] as const)
      if (needed && !now[language]) wrong[`${field}.${language}`] = "text";
    return now;
  };
  /** The API refuses the same English name twice, in the plans or in one plan's lines. */
  const once = (seen: Map<string, string>, field: string, { en }: PlanText) => {
    const name = en.toLowerCase();
    const first = seen.get(name);
    // Both, because either can be the one that was just typed
    if (name && first) wrong[`${field}.en`] = wrong[`${first}.en`] = "twice";
    seen.set(name, field);
  };
  const allowed = (id: string, typed: DraftLimits): Limits => {
    const read = (field: LimitField, value: string | null, range: Range) =>
      value === null ? null : number(`${id}.limits.${field}`, "limit", value, range);
    const most = (field: LineRule) => read(field, typed[field], limits[field]);
    return {
      children: most("children"),
      oneToOne: most("oneToOne"),
      groupSessions: most("groupSessions"),
      minutes: eachPlanet((planet) =>
        read(`minutes.${planet}`, typed.minutes[planet], limits.minutes),
      ),
      levelUp: typed.levelUp,
      teacherReview: typed.teacherReview,
      placementTest: typed.placementTest,
    };
  };
  const names = new Map<string, string>();
  const written = ({ id, name, tagline, hidden, items, limits: own }: DraftPlan): FreeValues => {
    const lines = new Map<string, string>();
    const allows = allowed(id, own);
    const plan = {
      name: words(`${id}.name`, name),
      tagline: words(`${id}.tagline`, tagline, false),
      hidden,
      items: items.map((item) => {
        const label = words(`${item.id}.label`, item.label);
        once(lines, `${item.id}.label`, label);
        return {
          label,
          count: item.rule
            ? allows[item.rule]
            : item.count.trim()
              ? number(`${item.id}.count`, "count", item.count, limits.count)
              : null,
          rule: item.rule,
        };
      }),
      limits: allows,
    };
    once(names, `${id}.name`, plan.name);
    return plan;
  };
  const rate = (name: Rate) => number(name, name, draft.custom.rates[name], rangeOf(name, limits));
  const values: PlanValues = {
    free: written(draft.free),
    plans: draft.plans.map((plan) => ({
      key: plan.key,
      ...written(plan),
      monthlyCents: number(`${plan.id}.price`, "monthlyCents", plan.price, limits.monthlyCents),
      discount: number(`${plan.id}.discount`, "discount", plan.discount, limits.discount),
    })),
    custom: {
      name: words("custom.name", draft.custom.name),
      planets: Object.fromEntries(
        PLANETS.map((planet) => [
          planet,
          Object.fromEntries(PLANET_RATES.map((name) => [name, rate(`${planet}.${name}`)])),
        ]),
      ) as PlanValues["custom"]["planets"],
      ...(Object.fromEntries(FLAT_RATES.map((name) => [name, rate(name)])) as Record<
        FlatRate,
        number
      >),
      hidden: draft.custom.hidden,
    },
    discounts: Object.fromEntries(
      DISCOUNTS.map((name) => [
        name,
        number(name, name, draft.discounts[name], rangeOf(name, limits)),
      ]),
    ) as PlanValues["discounts"],
  };
  const noneSold = [...values.plans, values.custom].every((plan) => plan.hidden);
  return { values, wrong, noneSold };
}
