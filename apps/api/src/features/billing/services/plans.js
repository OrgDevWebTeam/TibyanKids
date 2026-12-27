// Everything the Subscription page sells, in one place: the plans, the custom plan's rates and the
// payment cycles. The numbers here are where the platform starts, from Figma "Parent Dashboard",
// sections 12 and 12A. A platform admin can change them (planSettings.js). The web app reads them
// from the API and never has its own.
import AppError from "../../../shared/AppError.js";
import {
  CURRENCY,
  PLANETS,
  MINUTES_STEP,
  CYCLES,
  CUSTOM_KEY,
  FREE_KEY,
  NO_LIMITS,
  kindOf,
  line,
  DEFAULT_PLAN_VALUES,
  switchLines,
  linesOfPlan,
  completeValues,
} from "./planLines.js";

/** Whether an admin added this plan. */
const isAdded = (key) => key.startsWith("plan_");

let values = completeValues();

/** Only planSettings.js calls this. */
export const usePlanValues = (next) => void (values = next);

/** The plans in use now. */
export const planValues = () => values;

/** The plan on sale with this key. */
const offerOf = (key) => values.plans.find((plan) => plan.key === key);

/** The error for a plan that is not on sale. */
const notSold = () => new AppError(409, "This plan is not sold any more", "plan_hidden");

/** A plan's name now, in both languages, also after it was deleted. */
export const nameOf = (key) =>
  // The deleted ones are only for families that still have one
  (
    ({ [CUSTOM_KEY]: values.custom, [FREE_KEY]: values.free })[key] ??
    offerOf(key) ??
    values.deleted.find((plan) => plan.key === key) ??
    DEFAULT_PLAN_VALUES.plans.find((plan) => plan.key === key)
  )?.name ?? { en: key, ar: key };

/** What a family picked in its custom plan. Undefined: a plan from before it could pick all of it. */
const pickedOf = (plan) => plan.picked?.toObject?.() ?? plan.picked ?? undefined;

/** What a plan somebody has allows now: the admin's limits, not the ones of the day it was bought. */
export function limitsOfPlan(plan) {
  if (plan.key === FREE_KEY) return values.free.limits;
  if (plan.key === CUSTOM_KEY) {
    const picked = pickedOf(plan);
    if (!picked) return { ...NO_LIMITS, children: plan.children, oneToOne: plan.sessions };
    const { planets, ...limits } = picked;
    // A planet that was not picked is closed
    const minutes = Object.fromEntries(PLANETS.map((planet) => [planet, planets[planet] ?? 0]));
    // It is part of every paid plan, so there is nothing to pick
    return { ...limits, children: plan.children, minutes, placementTest: true };
  }
  const found = offerOf(plan.key) ?? values.deleted.find(({ key }) => key === plan.key);
  return found?.limits ?? NO_LIMITS;
}

/** For the audit log and PayPal: "family", or the English name of a plan an admin added. */
export const plainName = (key) => (isAdded(key) ? nameOf(key).en : key);

/** What a plan gives, as numbers. 0: no limit, or the plan has no such line. */
function numbersOf({ limits }) {
  return {
    children: limits.children ?? 0,
    sessions: limits.oneToOne ?? 0,
    unlimitedSessions: limits.oneToOne === null,
    perChild: true,
    teacherReview: limits.teacherReview,
  };
}

/** The price with so many percent off. */
const less = (cents, percent) => cents - Math.round((cents * percent) / 100);

/** A custom plan's price a month: everything that was picked, for each child. */
function customCents(children, { planets, oneToOne, groupSessions, teacherReview, levelUp }) {
  const rates = values.custom;
  const onPlanets = Object.entries(planets).reduce((sum, [planet, minutes]) => {
    const { planetCents, minutesCents } = rates.planets[planet];
    return sum + planetCents + (minutes / MINUTES_STEP) * minutesCents;
  }, 0);
  const oneChild =
    rates.childCents +
    onPlanets +
    oneToOne * rates.oneToOneCents +
    groupSessions * rates.groupCents +
    (teacherReview ? rates.reviewCents : 0) +
    (levelUp ? rates.levelUpCents : 0);
  return children * oneChild;
}

/** What a custom plan gives, as lines. */
const linesOfPicked = (children, picked) => [
  line("children", children),
  ...PLANETS.filter((planet) => picked.planets[planet]).map((planet) =>
    line(`minutes_${planet}`, picked.planets[planet]),
  ),
  ...(picked.oneToOne ? [line("one_to_one", picked.oneToOne)] : []),
  ...(picked.groupSessions ? [line("group_sessions", picked.groupSessions)] : []),
  ...switchLines(picked),
];

/** A plan made of what the family picked. */
function customPlan({ children, ...picked }) {
  return {
    monthlyCents: customCents(children, picked),
    children,
    tracks: Object.keys(picked.planets).length,
    sessions: picked.oneToOne,
    perChild: true,
    teacherReview: picked.teacherReview,
    picked,
    items: linesOfPicked(children, picked),
  };
}

/** The plan a family asks for, with its price now; a price never comes from the request. */
export function planFrom({ key, cycle, ...choice }) {
  const { months, customOnly } = CYCLES[cycle];
  const discount = values.discounts[cycle] ?? 0;
  const custom = key === CUSTOM_KEY;
  const offer = custom ? null : offerOf(key);
  if (!custom && !offer) throw notSold();
  if (customOnly && !custom) throw new AppError(400, "This plan is paid monthly or yearly");
  if (custom && !choice.planets) throw new AppError(400, "Choose what the plan has");

  const base = custom
    ? customPlan(choice)
    : {
        monthlyCents: less(offer.monthlyCents, offer.discount),
        tracks: 0,
        ...numbersOf(offer),
        items: linesOfPlan(offer),
      };
  return {
    key,
    cycle,
    ...base,
    // What one payment takes
    priceCents: less(base.monthlyCents, discount) * months,
    trackList: [],
    name: nameOf(key),
  };
}

/** The plan as a plain object. */
const plain = (plan) => plan.toObject?.() ?? plan;

/** The choice that gives a plan somebody has. */
const choiceOf = ({ key, cycle, children, ...plan }) =>
  key === CUSTOM_KEY ? { key, cycle, children, ...pickedOf(plan) } : { key, cycle };

/** Bought before a custom plan was made of what it is now. Nothing can work out its price again. */
const isOldCustom = (plan) => plan?.key === CUSTOM_KEY && !pickedOf(plan);

/** A plan somebody has, at today's price; a deleted or old custom one stays as it was bought. */
export function planToday(plan) {
  if (isOldCustom(plan) || (plan.key !== CUSTOM_KEY && !offerOf(plan.key))) return plain(plan);
  return planFrom(choiceOf(plain(plan)));
}

/** What a custom plan is made of, always written the same way. */
const madeOf = (plan) => {
  const picked = pickedOf(plan);
  if (!picked) return [plan.sessions, ...[...plan.trackList].sort()].join();
  const { planets, oneToOne, groupSessions, teacherReview, levelUp } = picked;
  const minutes = PLANETS.map((planet) => planets[planet] ?? 0);
  return JSON.stringify([minutes, oneToOne, groupSessions, teacherReview, levelUp]);
};

/** Whether two plans are the same, also in what was picked. */
export const samePlan = (a, b) =>
  a.key === b.key &&
  a.cycle === b.cycle &&
  (a.key !== CUSTOM_KEY || (a.children === b.children && madeOf(a) === madeOf(b)));

/** Throws when a family picked more than a custom plan can have now. */
function assertPossible({ children, picked }) {
  const { maxChildren, maxOneToOne, maxGroup, maxMinutes } = values.custom;
  if (
    children > maxChildren ||
    picked.oneToOne > maxOneToOne ||
    picked.groupSessions > maxGroup ||
    Object.values(picked.planets).some((minutes) => minutes > maxMinutes)
  )
    throw new AppError(400, "This is more than a custom plan can have");
}

/** The plan a parent chooses, if it is sold; the one they have can always be paid again. */
export function planForSale(choice, current) {
  const custom = choice.key === CUSTOM_KEY;
  const asBought = custom ? !choice.planets && isOldCustom(current) : !offerOf(choice.key);
  if (asBought && current?.key === choice.key && current.cycle === choice.cycle)
    return plain(current);
  const plan = planFrom(choice);
  if (current && samePlan(current, plan)) return plan;
  const own = current?.key === plan.key;
  if (!own && (custom ? values.custom : offerOf(plan.key)).hidden) throw notSold();
  if (custom) assertPossible(plan);
  return plan;
}

/** The plan's lines, each with its kind. */
const shownItems = (plan, free) =>
  linesOfPlan(plan, free).map((item) => ({ ...item, kind: kindOf(item) }));

/** What a plan's lines and numbers say now; null for a custom or a deleted one, which stay as bought. */
export function givesNow(key) {
  const offer = offerOf(key);
  return offer ? { items: shownItems(offer), ...numbersOf(offer) } : null;
}

/** The plans that are sold and the rates, for the page. `free` is null when it is not shown. */
export const catalog = () => ({
  currency: CURRENCY,
  free: values.free.hidden
    ? null
    : {
        name: values.free.name,
        tagline: values.free.tagline,
        items: shownItems(values.free, true),
      },
  plans: values.plans
    .filter((plan) => !plan.hidden)
    .map((plan) => ({
      key: plan.key,
      name: plan.name,
      tagline: plan.tagline,
      // What is paid, with the plan's discount off. The full prices are for the card to cross out
      monthlyCents: less(plan.monthlyCents, plan.discount),
      yearlyCents: planFrom({ key: plan.key, cycle: "yearly" }).priceCents,
      discount: plan.discount,
      fullMonthlyCents: plan.monthlyCents,
      fullYearlyCents: less(plan.monthlyCents, values.discounts.yearly) * CYCLES.yearly.months,
      items: shownItems(plan),
      ...numbersOf(plan),
    })),
  custom: values.custom,
  planets: PLANETS,
  cycles: Object.entries(CYCLES).map(([key, cycle]) => ({
    key,
    months: cycle.months,
    discount: values.discounts[key] ?? 0,
    customOnly: cycle.customOnly ?? false,
  })),
});
