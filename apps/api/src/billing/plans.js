// Everything the Subscription page sells, in one place: the plans, the custom plan's rates and the
// payment cycles, with the numbers of Figma "Parent Dashboard", sections 12 and 12A. They are NOT
// approved prices yet: the PM decides them. The web app reads them from the API and never has its own.
import AppError from "../utils/AppError.js";

export const CURRENCY = "USD";

export const TRACKS = Object.freeze(["quran", "arabic", "faith", "stories"]);

/** How often a plan is paid. `discount` is a percentage of the monthly price. */
export const CYCLES = Object.freeze({
  monthly: { months: 1, discount: 0 },
  // Only in the custom plan's design
  six_months: { months: 6, discount: 15, customOnly: true },
  yearly: { months: 12, discount: 25 },
});

// Cents, never fractions of a dollar
export const PLANS = Object.freeze({
  starter: { monthlyCents: 900, children: 1, tracks: 2, sessions: 2, perChild: false },
  family: { monthlyCents: 1900, children: 5, tracks: 4, sessions: 4, perChild: true },
  family_plus: {
    monthlyCents: 2900,
    children: 5,
    tracks: 4,
    sessions: 8,
    perChild: true,
    teacherReview: true,
  },
});

export const CUSTOM = Object.freeze({
  // For each track and child, and for each live session, a month
  trackCents: 400,
  sessionCents: 300,
  maxChildren: 5,
  maxSessions: 40,
});

export const PLAN_KEYS = Object.freeze([...Object.keys(PLANS), "custom"]);

/**
 * The plan a family asks for, with its price. Only the choice comes from the request: the price is
 * always worked out here. The result is kept with the subscription and with each payment, so a
 * later change of these prices never changes what a family already bought.
 */
export function planFrom({ key, cycle, tracks = [], children, sessions }) {
  const { months, discount, customOnly } = CYCLES[cycle];
  const custom = key === "custom";
  if (customOnly && !custom) throw new AppError(400, "This plan is paid monthly or yearly");

  const base = custom
    ? {
        monthlyCents: tracks.length * children * CUSTOM.trackCents + sessions * CUSTOM.sessionCents,
        children,
        tracks: tracks.length,
        trackList: [...tracks],
        sessions,
        perChild: false,
      }
    : PLANS[key];

  const monthly = base.monthlyCents - Math.round((base.monthlyCents * discount) / 100);
  return {
    key,
    cycle,
    monthlyCents: base.monthlyCents,
    // What one payment takes
    priceCents: monthly * months,
    children: base.children,
    tracks: base.tracks,
    trackList: base.trackList ?? [],
    sessions: base.sessions,
    perChild: base.perChild,
    teacherReview: base.teacherReview ?? false,
  };
}

export const samePlan = (a, b) =>
  a.key === b.key &&
  a.cycle === b.cycle &&
  (a.key !== "custom" ||
    (a.children === b.children &&
      a.sessions === b.sessions &&
      [...a.trackList].sort().join() === [...b.trackList].sort().join()));

/** The plans and the rates, for the page. */
export const catalog = () => ({
  currency: CURRENCY,
  plans: Object.keys(PLANS).map((key) => ({
    key,
    ...PLANS[key],
    teacherReview: PLANS[key].teacherReview ?? false,
    yearlyCents: planFrom({ key, cycle: "yearly" }).priceCents,
  })),
  custom: CUSTOM,
  tracks: TRACKS,
  cycles: Object.entries(CYCLES).map(([key, cycle]) => ({
    key,
    months: cycle.months,
    discount: cycle.discount,
    customOnly: cycle.customOnly ?? false,
  })),
});
