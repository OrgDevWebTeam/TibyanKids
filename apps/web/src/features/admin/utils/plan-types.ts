import type { AccountType, Cycle, PlanText } from "./subscriptions";

// What the plans cost and give (docs/contracts/admin-plans.md), and changing one parent's plan
// (docs/contracts/admin-subscriptions.md). What is allowed always comes from the API.

export type PlanKey = Exclude<AccountType, "free">;

export const PLANETS = ["quran", "arabic", "faith", "character", "story"] as const;

export type Planet = (typeof PLANETS)[number];
export type Picked = {
  planets: Partial<Record<Planet, number>>;
  oneToOne: number;
  groupSessions: number;
  teacherReview: boolean;
  levelUp: boolean;
};
/** All but the first two are the custom plan's. */
export type PlanChoice = { key: PlanKey; cycle: Cycle; children?: number } & Partial<Picked>;

/** One line of what a plan includes. `count` null: it has no number. */
export type Item = { label: PlanText; count: number | null; rule: LineRule | null };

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
export type FreeValues = Omit<PlanOfferValues, "key" | "monthlyCents" | "discount">;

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
export type Range = [number, number];
export type Limit =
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

/** A planet, and every 5 minutes a day on it. */
export const PLANET_RATES = ["planetCents", "minutesCents"] as const;
export type PlanetRate = (typeof PLANET_RATES)[number];
export const FLAT_RATES = [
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
export type FlatRate = (typeof FLAT_RATES)[number];
/** Everything in the custom plan that has a number: "childCents", "quran.planetCents". */
export const RATES: readonly Rate[] = [
  ...PLANETS.flatMap((planet) => PLANET_RATES.map((rate) => `${planet}.${rate}` as const)),
  ...FLAT_RATES,
];

export const DISCOUNTS = ["six_months", "yearly"] as const;

export type Rate = FlatRate | `${Planet}.${PlanetRate}`;
export type Discount = (typeof DISCOUNTS)[number];
