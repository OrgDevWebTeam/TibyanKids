import { apiRequest } from "@/shared/api/client";
import { type AccountRow, type AccountType, type Cycle, type PlanText } from "./subscriptions";

// What the plans cost and give (docs/contracts/admin-plans.md), and changing one parent's plan
// (docs/contracts/admin-subscriptions.md). What is allowed always comes from the API.

type PlanKey = Exclude<AccountType, "free">;
export const PLANETS = ["quran", "arabic", "faith", "character", "story"] as const;
export type Planet = (typeof PLANETS)[number];
type Picked = {
  planets: Partial<Record<Planet, number>>;
  oneToOne: number;
  groupSessions: number;
  teacherReview: boolean;
  levelUp: boolean;
};
/** All but the first two are the custom plan's. */
type PlanChoice = { key: PlanKey; cycle: Cycle; children?: number } & Partial<Picked>;

/** One line of what a plan includes. `count` null: it has no number. */
type Item = { label: PlanText; count: number | null; rule: LineRule | null };

/** The limits a line can take its number from. */
export const LINE_RULES = ["children", "oneToOne", "groupSessions"] as const;
export type LineRule = (typeof LINE_RULES)[number];
export const SWITCHES = ["levelUp", "teacherReview", "placementTest"] as const;
export type LimitField = LineRule | `minutes.${Planet}` | (typeof SWITCHES)[number];
/** What a plan allows. `minutes` is a day on each planet. null: no limit. */
export type Limits = Record<LineRule, number | null> &
  Record<(typeof SWITCHES)[number], boolean> & { minutes: Record<Planet, number | null> };
export type PlanOfferValues = {
  /** null: a new plan. The API makes its key. */
  key: PlanKey | null;
  name: PlanText;
  tagline: PlanText;
  monthlyCents: number;
  /** Percent off every payment. */
  discount: number;
  hidden: boolean;
  items: Item[];
  limits: Limits;
};
/** What a parent without a plan has. It always costs nothing. */
type FreeValues = Omit<PlanOfferValues, "key" | "monthlyCents" | "discount">;
export type PlanValues = {
  free: FreeValues;
  plans: PlanOfferValues[];
  /** Every price is for one child and one month. */
  custom: Record<FlatRate, number> & {
    name: PlanText;
    planets: Record<Planet, Record<PlanetRate, number>>;
    hidden: boolean;
  };
  discounts: { six_months: number; yearly: number };
};
type Range = [number, number];
type Limit =
  | "monthlyCents"
  | "count"
  | "children"
  | "oneToOne"
  | "groupSessions"
  | "minutes"
  | "customMinutes"
  | "rateCents"
  | "discount"
  | "plans"
  | "items"
  | "name"
  | "label"
  | "tagline";
export type PlanSettings = {
  version: number;
  values: PlanValues;
  limits: Record<Limit, Range>;
  /** The labels of the lines the app writes in its own words. */
  kinds: Record<string, PlanText>;
};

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
/** A planet, and every 5 minutes a day on it. */
export const PLANET_RATES = ["planetCents", "minutesCents"] as const;
type PlanetRate = (typeof PLANET_RATES)[number];
const FLAT_RATES = [
  "childCents",
  "reviewCents",
  "levelUpCents",
  "oneToOneCents",
  "maxOneToOne",
  "groupCents",
  "maxGroup",
  "maxChildren",
  "maxMinutes",
] as const;
type FlatRate = (typeof FLAT_RATES)[number];
/** Everything in the custom plan that has a number: "childCents", "quran.planetCents". */
const RATES: readonly Rate[] = [
  ...PLANETS.flatMap((planet) => PLANET_RATES.map((rate) => `${planet}.${rate}` as const)),
  ...FLAT_RATES,
];
export const DISCOUNTS = ["six_months", "yearly"] as const;
export type Rate = FlatRate | `${Planet}.${PlanetRate}`;
type Discount = (typeof DISCOUNTS)[number];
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

export const isMoney = (name: string) => name.endsWith("Cents");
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
export const rangeOf = (name: Rate | Discount, limits: PlanSettings["limits"]) =>
  limits[LIMIT_OF[name] ?? "rateCents"];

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
export function limitOf(limits: Limits, field: LimitField): number | boolean | null {
  const planet = planetOf(field);
  return planet ? limits.minutes[planet] : limits[field as Exclude<keyof Limits, "minutes">];
}
const limitChanges = (from: Limits, to: Limits) =>
  LIMIT_FIELDS.filter((field) => limitOf(from, field) !== limitOf(to, field));

const eachPlanet = <T>(value: (planet: Planet) => T) =>
  Object.fromEntries(PLANETS.map((planet) => [planet, value(planet)])) as Record<Planet, T>;
const text = (value: number | null) => (value === null ? null : String(value));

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
const newId = () => `new-${++made}`;
export const emptyItem = (): DraftItem => ({
  id: newId(),
  label: { en: "", ar: "" },
  count: "",
  rule: null,
});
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
const freeOffer = (free: FreeValues): PlanOfferValues => ({
  ...free,
  key: FREE,
  monthlyCents: 0,
  discount: 0,
});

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
const clean = ({ en, ar }: PlanText): PlanText => ({ en: en.trim(), ar: ar.trim() });

/**
 * The values to save, and what is wrong by the name of its field: "family.price",
 * "family-0.label.ar", "quran.planetCents", "yearly".
 */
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
export const isChanged = ({ customName, customHidden, ...lists }: ReturnType<typeof changesOf>) =>
  customName || customHidden || Object.values(lists).some((list) => list.length > 0);

export const getPlanSettings = (token: string) =>
  apiRequest<PlanSettings>("/api/v1/admin/plans", { token });

/** One parent's plan now. `seen` goes back with a change, so nobody else's change is overwritten. */
export type ParentPlan = {
  type: AccountType;
  state: AccountRow["state"];
  plan: {
    key: PlanKey;
    name?: PlanText;
    cycle: Cycle;
    children: number;
    sessions: number;
    /** What an old custom plan had. */
    trackList: ("quran" | "arabic" | "faith" | "stories")[];
    picked?: Picked | null;
  } | null;
  periodEnd: string | null;
  /** False: a plan needs free months, because no time is open now. */
  openTime: boolean;
  canCancel: boolean;
  seen: string;
};
export type PlanPreview = {
  periodEnd: string;
  /** null: the plan ends on `periodEnd` and nothing is paid. */
  nextPaymentAt: string | null;
  nextPaymentCents: number | null;
};

const parentPath = (id: string) => "/api/v1/admin/subscriptions/" + id;
export const getParentPlan = (token: string, id: string) =>
  apiRequest<ParentPlan>(parentPath(id), { token });
export const previewParentPlan = (
  token: string,
  id: string,
  body: { plan: PlanChoice; months: number; seen: string },
) => apiRequest<PlanPreview>(parentPath(id) + "/preview", { token, method: "POST", body });
