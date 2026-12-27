// Everything the Subscription page sells, in one place: the plans, the custom plan's rates and the
// payment cycles. The numbers here are where the platform starts, from Figma "Parent Dashboard",
// sections 12 and 12A. A platform admin can change them (planSettings.js). The web app reads them
// from the API and never has its own.
import AppError from "../../../shared/AppError.js";

export const CURRENCY = "USD";

/** The planets of the app. A custom plan has the ones the family picks; any other plan has all. */
export const PLANETS = Object.freeze(["quran", "arabic", "faith", "character", "story"]);
/** What a custom plan was made of before a family could pick planets and minutes. */
export const TRACKS = Object.freeze(["quran", "arabic", "faith", "stories"]);
/** The minutes on a planet are sold in steps of this. */
export const MINUTES_STEP = 5;

/** How often a plan is paid. The discounts are in the values below. */
export const CYCLES = Object.freeze({
  monthly: { months: 1 },
  // Only in the custom plan's design
  six_months: { months: 6, customOnly: true },
  yearly: { months: 12 },
});

export const CUSTOM_KEY = "custom";
/** What a family without a plan has. Nobody buys it, so it is not one of `plans`. */
export const FREE_KEY = "free";
/** The first plans' keys, the custom plan's, and the ones made for plans an admin adds. */
export const PLAN_KEY = /^(starter|family|family_plus|custom|plan_[0-9a-f]{8})$/;
export const isAdded = (key) => key.startsWith("plan_");

/** The most an admin can set, and so the most a request can ask for. */
export const PLAN_LIMITS = Object.freeze({
  monthlyCents: [100, 100_000],
  // The number of a line of a plan, such as 5 children
  count: [0, 10_000],
  children: [1, 20],
  // Every price of the custom plan
  rateCents: [0, 100_000],
  discount: [0, 90],
  couponPercent: [1, 100],
  couponCode: [3, 20],
  couponDuration: [1, 100],
  couponFamilies: [1, 1_000_000],
  plans: [0, 12],
  items: [0, 12],
  name: [1, 40],
  label: [1, 60],
  tagline: [0, 120],
  // What a plan allows (planLimits.js)
  oneToOne: [0, 100],
  groupSessions: [0, 100],
  minutes: [1, 600],
  // The most a custom plan can have on a planet
  customMinutes: [5, 600],
});

/** The same number of minutes on every planet. */
export const onEachPlanet = (minutes) =>
  Object.freeze(Object.fromEntries(PLANETS.map((planet) => [planet, minutes])));

/**
 * What a plan allows, for each child: the one-to-one and group sessions a month, the minutes a day
 * on each planet by its name, whether the child moves up a level, whether a teacher reviews their
 * readings, and whether they take the placement test (without it they start as a beginner). `children` is the family's. null: no limit.
 */
const NO_LIMITS = Object.freeze({
  children: null,
  oneToOne: null,
  groupSessions: null,
  minutes: onEachPlanet(null),
  levelUp: true,
  teacherReview: true,
  placementTest: true,
});
/** The free plan until an admin sets its limits: a look at the planets for one child. */
const FREE_LIMITS = Object.freeze({
  children: 1,
  oneToOne: 0,
  groupSessions: 0,
  minutes: onEachPlanet(30),
  levelUp: false,
  teacherReview: false,
  placementTest: false,
});
/** The limits a line of a plan can take its number from. */
export const LINE_RULES = Object.freeze(["children", "oneToOne", "groupSessions"]);

/**
 * The lines the app has its own words for, such as "Up to 5 children". A line is one of these while
 * its label is exactly this in both languages. Any other line is shown as it was written.
 */
export const KINDS = Object.freeze({
  children: { en: "Children", ar: "الأطفال" },
  sessions: { en: "Live sessions a month", ar: "الجلسات المباشرة شهريًا" },
  sessions_per_child: {
    en: "Live sessions a month per child",
    ar: "الجلسات المباشرة شهريًا لكل طفل",
  },
  review: { en: "Teacher review", ar: "مراجعة المعلّم" },
  level_up: { en: "Moving up in levels", ar: "التقدّم في المستويات" },
  placement: { en: "Placement test", ar: "اختبار تحديد المستوى" },
  // The lines of the limits (limitLines)
  one_to_one: {
    en: "One-to-one sessions a month for each child",
    ar: "الجلسات الفردية شهريًا لكل طفل",
  },
  group_sessions: {
    en: "Group sessions a month for each child",
    ar: "الجلسات الجماعية شهريًا لكل طفل",
  },
  minutes: { en: "Minutes a day on each planet", ar: "الدقائق يوميًا في كل كوكب" },
  // When the planets do not all have the same, and in a custom plan
  minutes_quran: { en: "Minutes a day on Quran", ar: "الدقائق يوميًا في القرآن" },
  minutes_arabic: { en: "Minutes a day on Arabic", ar: "الدقائق يوميًا في العربية" },
  minutes_faith: { en: "Minutes a day on Faith", ar: "الدقائق يوميًا في الإيمان" },
  minutes_character: { en: "Minutes a day on Manners", ar: "الدقائق يوميًا في الأخلاق" },
  minutes_story: { en: "Minutes a day on Story", ar: "الدقائق يوميًا في القصص" },
  // The same without a limit
  unlimited_children: { en: "Unlimited children", ar: "عدد غير محدود من الأطفال" },
  unlimited_one_to_one: { en: "Unlimited one-to-one sessions", ar: "جلسات فردية غير محدودة" },
  unlimited_group_sessions: { en: "Unlimited group sessions", ar: "جلسات جماعية غير محدودة" },
  unlimited_minutes: { en: "Unlimited time on each planet", ar: "وقت غير محدود في كل كوكب" },
  unlimited_minutes_quran: { en: "Unlimited time on Quran", ar: "وقت غير محدود في القرآن" },
  unlimited_minutes_arabic: { en: "Unlimited time on Arabic", ar: "وقت غير محدود في العربية" },
  unlimited_minutes_faith: { en: "Unlimited time on Faith", ar: "وقت غير محدود في الإيمان" },
  unlimited_minutes_character: { en: "Unlimited time on Manners", ar: "وقت غير محدود في الأخلاق" },
  unlimited_minutes_story: { en: "Unlimited time on Story", ar: "وقت غير محدود في القصص" },
});

export function kindOf({ label, count }) {
  const [kind] =
    Object.entries(KINDS).find(([, own]) => own.en === label.en && own.ar === label.ar) ?? [];
  // "Up to {count} children" needs its number, and a review has none
  return kind && /^(review|level_up|placement|unlimited_.*)$/.test(kind) === (count === null)
    ? kind
    : null;
}

const line = (kind, count = null) => ({ label: KINDS[kind], count });

/**
 * What an admin can change. Money is in cents, never fractions of a dollar. `discounts` are a
 * percentage of the monthly price for paying longer. A plan's own `discount` is off its price for as
 * long as the admin keeps it. A hidden plan is not sold; families that have it keep it. The custom
 * plan has a price for each thing a family can pick in it, always for one child and one month.
 * `deleted` has the names of the plans that were deleted, for the families that still have one.
 */
export const DEFAULT_PLAN_VALUES = Object.freeze({
  free: {
    name: { en: "Free", ar: "المجانية" },
    tagline: {
      en: "Look around before you choose a plan.",
      ar: "تعرّفوا إلى تبيان قبل اختيار خطة.",
    },
    hidden: false,
    items: [
      {
        label: { en: "Your children's progress stays saved", ar: "يبقى تقدم أطفالكم محفوظًا" },
        count: null,
      },
      { label: { en: "No card needed", ar: "لا حاجة إلى بطاقة" }, count: null },
    ],
    limits: FREE_LIMITS,
  },
  plans: [
    {
      key: "starter",
      name: { en: "Starter", ar: "البداية" },
      tagline: { en: "A simple way to begin.", ar: "بداية بسيطة." },
      monthlyCents: 900,
      hidden: false,
      items: [line("children", 1), line("sessions", 2)],
    },
    {
      key: "family",
      name: { en: "Family", ar: "العائلة" },
      tagline: {
        en: "The whole journey, for all your children.",
        ar: "الرحلة كاملة، لجميع أطفالكم.",
      },
      monthlyCents: 1900,
      hidden: false,
      items: [line("children", 5), line("sessions_per_child", 4)],
    },
    {
      key: "family_plus",
      name: { en: "Family+", ar: "العائلة+" },
      tagline: {
        en: "More one-to-one sessions, and a teacher's review.",
        ar: "جلسات فردية أكثر، ومراجعة من معلّم.",
      },
      monthlyCents: 2900,
      hidden: false,
      items: [line("children", 5), line("sessions_per_child", 8)],
    },
  ],
  custom: {
    name: { en: "Custom", ar: "المخصّصة" },
    // The profile of the child
    childCents: 200,
    // A planet, and every 5 minutes a day on it
    planets: Object.fromEntries(
      PLANETS.map((planet) => [planet, { planetCents: 200, minutesCents: 50 }]),
    ),
    oneToOneCents: 300,
    groupCents: 150,
    reviewCents: 300,
    levelUpCents: 100,
    // The most a family can pick: children, sessions a month and minutes a day on a planet
    maxChildren: 5,
    maxOneToOne: 12,
    maxGroup: 12,
    maxMinutes: 120,
    hidden: false,
  },
  discounts: { six_months: 15, yearly: 25 },
  deleted: [],
});

// The lines that were about a limit before a line could say so
const RULE_OF = { children: "children", sessions: "oneToOne", sessions_per_child: "oneToOne" };

/** The lines, with the number of a limit where a line follows one. */
export const linesWith = (items, limits) =>
  items.map(({ label, count, rule }) => ({
    label,
    count: rule ? limits[rule] : count,
    rule: rule ?? null,
  }));

const LIMIT_KINDS = {
  children: "children",
  oneToOne: "one_to_one",
  groupSessions: "group_sessions",
};

/**
 * Each limit is a line of the plan by itself, in the app's words. An item with a `rule` only gives
 * that line another name, so one with the app's own name is not kept.
 */
const renamed = (items) =>
  items.filter((item) => !item.rule || !RULE_OF[kindOf({ ...item, count: item.count ?? 0 })]);

/** What is on or off in a plan, and its line while it is on. */
const SWITCH_KINDS = {
  levelUp: "level_up",
  teacherReview: "review",
  placementTest: "placement",
};
const switchLines = (limits) =>
  Object.entries(SWITCH_KINDS)
    .filter(([name]) => limits[name])
    .map(([, kind]) => line(kind));
/** Those lines come from the switches only, so one that was written by hand is not kept. */
/** Lines of plans saved earlier that the app does not write any more. */
const OLD_LINES = ["Learning tracks", "Children move up levels"];
const isSwitchLine = (item) => Object.values(SWITCH_KINDS).includes(kindOf(item));

const timeLine = (kind, minutes) =>
  minutes === null ? line(`unlimited_${kind}`) : line(kind, minutes);
/** The time on the planets: one line while it is the same on all of them, else one for each. */
function timeLines(minutes) {
  const [first, ...others] = PLANETS.map((planet) => minutes[planet]);
  return others.every((other) => other === first)
    ? [timeLine("minutes", first)]
    : PLANETS.map((planet) => timeLine(`minutes_${planet}`, minutes[planet]));
}

/**
 * The lines of the limits. 0 has no line. Without a limit the line says "unlimited"; the free plan's
 * card only says so about the time, or it would look like more than the paid ones.
 */
function limitLines({ items, limits }, free) {
  const lines = Object.entries(LIMIT_KINDS).flatMap(([rule, kind]) => {
    const own = items.find((item) => item.rule === rule)?.label;
    if (limits[rule]) return [{ label: own ?? KINDS[kind], count: limits[rule] }];
    if (limits[rule] === 0 || free) return [];
    const label = own
      ? { en: `${own.en}: unlimited`, ar: `${own.ar}: بلا حدود` }
      : KINDS[`unlimited_${kind}`];
    return [{ label, count: null }];
  });
  return [...lines, ...timeLines(limits.minutes)];
}

/** Everything a plan's card says: its limits, then the lines an admin wrote. */
const linesOfPlan = (plan, free = false) => [
  ...limitLines(plan, free),
  ...switchLines(plan.limits),
  ...plan.items.filter((item) => !item.rule).map(({ label, count }) => ({ label, count })),
];

/**
 * The minutes by planet. Saved while there was one number for all of them, each planet has that one.
 * A planet without a number gets the most of the others, so nobody loses time.
 */
const timeOfEach = (limits) => {
  if (!limits) return limits;
  const { minutes = null } = limits;
  if (minutes === null || typeof minutes === "number")
    return { ...limits, minutes: onEachPlanet(minutes) };
  const given = Object.values(minutes);
  const most = given.length === 0 || given.includes(null) ? null : Math.max(...given);
  return {
    ...limits,
    minutes: Object.fromEntries(
      PLANETS.map((name) => [name, minutes[name] === null ? null : minutes[name] || most]),
    ),
  };
};

/**
 * Saved limits as they are read now. The placement test came later as a limit: until an admin saves
 * the plan again, every plan but the free one has it.
 */
const limitsRead = (limits, { placementTest = true } = {}) =>
  limits && { placementTest, ...timeOfEach(limits) };

/** Learning tracks are not something a plan gives any more: a line about them is not kept. */
const ownLines = (items) =>
  items.filter((item) => !OLD_LINES.includes(item.label.en) && !isSwitchLine(item));

/** A plan saved before plans had limits allows what its lines say. */
function withLimits(plan) {
  const lines = ownLines(plan.items);
  if (plan.limits) return { ...plan, items: renamed(lines), limits: limitsRead(plan.limits) };
  const items = lines.map((item) => ({ ...item, rule: RULE_OF[kindOf(item)] ?? null }));
  const said = Object.fromEntries(
    items.filter((item) => item.rule).map((item) => [item.rule, item.count]),
  );
  return { ...plan, items: renamed(items), limits: { ...NO_LIMITS, ...said } };
}

/** The rates that were saved. A rate that is newer than the last save has its first value. */
const customOf = (saved = {}) =>
  Object.fromEntries(
    Object.entries(DEFAULT_PLAN_VALUES.custom).map(([name, first]) => [name, saved[name] ?? first]),
  );

/** What was saved, over the first values: a part that is newer than the last save has its own. */
export function completeValues(saved) {
  const all = { ...DEFAULT_PLAN_VALUES, ...saved };
  const freeItems = ownLines(all.free.items);
  return {
    ...all,
    free: {
      ...all.free,
      items: renamed(freeItems.map((item) => ({ ...item, rule: item.rule ?? null }))),
      limits:
        limitsRead(all.free.limits, { placementTest: false }) ?? DEFAULT_PLAN_VALUES.free.limits,
    },
    plans: all.plans.map((plan) => {
      const { discount = 0, ...rest } = withLimits(plan);
      // Coupons were a part of a plan at first; now they are their own (features/billing/models/Coupon.js)
      delete rest.coupon;
      return { ...rest, discount };
    }),
    custom: customOf(all.custom),
    deleted: all.deleted.map((plan) =>
      plan.limits ? { ...plan, limits: limitsRead(plan.limits) } : plan,
    ),
  };
}

let values = completeValues();
/** Only planSettings.js calls this. */
export const usePlanValues = (next) => void (values = next);
export const planValues = () => values;

const offerOf = (key) => values.plans.find((plan) => plan.key === key);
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

/**
 * The plan a family asks for, with its price now. Only the choice comes from the request: the price
 * is always worked out here. The result is kept with the subscription and with each payment, so what
 * a family paid for is always known.
 */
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

const plain = (plan) => plan.toObject?.() ?? plan;

/** The choice that gives a plan somebody has. */
const choiceOf = ({ key, cycle, children, ...plan }) =>
  key === CUSTOM_KEY ? { key, cycle, children, ...pickedOf(plan) } : { key, cycle };

/** Bought before a custom plan was made of what it is now. Nothing can work out its price again. */
const isOldCustom = (plan) => plan?.key === CUSTOM_KEY && !pickedOf(plan);

/**
 * A plan somebody has, at today's price and with what it gives today. A plan that was deleted, and
 * an old custom one, stay as they were bought.
 */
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

/**
 * The plan a parent chooses, if it is sold. The one the family has can always be paid again
 * (`current`), also when it was hidden or deleted, or its limits were lowered since.
 */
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
