import { type Locale } from "@/shared/i18n/config";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { type Dictionary } from "@/shared/i18n/locale-data";
import { formatMoney } from "./money";
import {
  MINUTES_STEP,
  PLANETS,
  type Catalog,
  type CustomRates,
  type Cycle,
  type Picked,
  type Plan,
  type PlanChoice,
  type PlanItem,
  type PlanKey,
  type PlanText,
  type PlanOffer,
  type Subscription,
} from "@/shared/api/subscription-api";

type Words = Dictionary["subscription"];

/** Fills `{name}` slots in dictionary text. */
function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => values[name] ?? slot);
}

/** As the API makes them. */
const KEY = /^(starter|family|family_plus|custom|plan_[0-9a-f]{8})$/;
const CYCLES: readonly Cycle[] = ["monthly", "six_months", "yearly"];

/** "18 December 2026", "18 ديسمبر 2026" */
export function longDay(locale: Locale, iso: string): string {
  const options = { day: "numeric", month: "long", year: "numeric" } as const;
  return locale === "en"
    ? new Intl.DateTimeFormat("en-GB", options).format(new Date(iso))
    : formatDate(locale, new Date(iso), options);
}

/** The name a platform admin gave the plan, or the app's own. */
export const planName = (locale: Locale, t: Words, plan: { key: PlanKey; name?: PlanText }) =>
  plan.name?.[locale] ?? (t.names as Record<string, string>)[plan.key] ?? plan.key;

/** "Family, monthly" */
export const planLabel = (
  locale: Locale,
  t: Words,
  plan: { key: PlanKey; name?: PlanText; cycle: Cycle },
) => fill(t.planLabels[plan.cycle], { plan: planName(locale, t, plan) });

/** "4 live sessions a month per child" */
const sessionsText = (locale: Locale, t: Words, plan: PlanOffer) =>
  plural(locale, plan.sessions, plan.perChild ? t.features.sessionsPerChild : t.features.sessions);

/** "Up to 5 children", or a line as the platform admin wrote it: "Printed books: 3". */
export function itemText(locale: Locale, t: Words, { kind, label, count }: PlanItem): string {
  if (kind === "review") return t.features.teacherReview;
  if (count === null) return label[locale];
  if (kind === "children") return plural(locale, count, t.features.upToChildren);
  if (kind === "sessions") return plural(locale, count, t.features.sessions);
  if (kind === "sessions_per_child") return plural(locale, count, t.features.sessionsPerChild);
  if (kind === "one_to_one") return plural(locale, count, t.features.oneToOne);
  if (kind === "group_sessions") return plural(locale, count, t.features.groupSessions);
  if (kind === "minutes") return plural(locale, count, t.features.minutes);
  const planet = PLANETS.find((name) => kind === `minutes_${name}`);
  if (planet)
    return fill(plural(locale, count, t.features.planetMinutes), {
      planet: t.custom.planets[planet],
    });
  return `${label[locale]}: ${formatNumber(locale, count)}`;
}

/** The lines of a plan's card. */
export const planFeatures = (locale: Locale, t: Words, plan: PlanOffer): string[] =>
  plan.items?.map((item) => itemText(locale, t, item)) ?? [
    plural(locale, plan.children, t.features.upToChildren),
    ...(plan.teacherReview ? [t.features.teacherReview] : []),
    sessionsText(locale, t, plan),
  ];

/** The same lines for the plan a family has: an old custom one has no lines of its own. */
export const includedIn = (locale: Locale, t: Words, plan: Plan): string[] =>
  plan.key === "custom" && !plan.items
    ? [
        plural(locale, plan.children, t.features.children),
        plan.trackList.map((track) => t.custom.tracks[track]).join(locale === "ar" ? "، " : ", "),
        ...(plan.sessions > 0 ? [sessionsText(locale, t, plan)] : []),
      ]
    : planFeatures(locale, t, plan);

/** The one plan the page recommends: it covers every child. */
const RECOMMENDED: PlanKey = "family";

/** Never to a family that already has this plan or a bigger one. */
export const isRecommended = (offer: Pick<PlanOffer, "key" | "monthlyCents">, now?: Plan) =>
  offer.key === RECOMMENDED && (!now || now.monthlyCents < offer.monthlyCents);

/** A plan that can change in place. The others are paid now, so they go to the checkout. */
export const changesHere = (subscription: Subscription | null) =>
  subscription?.status === "active" || subscription?.status === "trialing";

/** Cancelled, or about to pause: it goes on first, then it can change. */
export const isStopping = (subscription: Subscription | null) =>
  subscription?.status === "cancelled" || Boolean(subscription?.pausesAt);

/** Lines whose numbers are only in the lines. */
const ONLY_LINES = /^((unlimited_)?group_sessions|level_up|placement)$/;

/** The line of a plan about the time on a planet: its own, or the one for all of them. */
const timeOn = (items: PlanItem[], planet: string) =>
  items.find(({ kind }) =>
    [`minutes_${planet}`, `unlimited_minutes_${planet}`, "minutes", "unlimited_minutes"].includes(
      kind ?? "",
    ),
  );
/** Whether the line is about minutes. */
const isTime = ({ kind }: PlanItem) => /^(unlimited_)?minutes/.test(kind ?? "");

/** The planets with less time in the smaller plan: the line now, and the one there if it has one. */
function lostTime(from: PlanItem[], to: PlanItem[]) {
  const lost: { had: PlanItem; left?: PlanItem }[] = [];
  for (const planet of PLANETS) {
    const [had, left] = [timeOn(from, planet), timeOn(to, planet)];
    if (!had || left?.count === null) continue;
    if (left && had.count !== null && had.count <= left.count) continue;
    // One line can be about all the planets: it is said once
    if (!lost.some((item) => item.had === had && item.left === left))
      lost.push(left ? { had, left } : { had });
  }
  return lost;
}

/** What a family with `kids` children loses when it moves from one plan to a smaller one. */
export function losses(locale: Locale, t: Words, from: Plan, to: Plan, kids: number): string[] {
  const c = t.change;
  const plan = planName(locale, t, to);
  const list: string[] = [];
  // An old custom plan only has their number. The others have a line for each
  if (!from.items && to.key === "custom" && from.key === "custom" && to.tracks < from.tracks)
    list.push(plural(locale, from.tracks - to.tracks, c.loseTracks));
  // 0: the plan says nothing about children
  if (to.children > 0 && kids > to.children) {
    list.push(
      fill(c.loseChildren, {
        plan,
        have: plural(locale, kids, t.features.children),
        covers: plural(locale, to.children, t.features.children),
      }),
    );
  }
  // For the children the family has now, so "2 in all" and "4 for each" can be compared
  const total = (item: Plan) =>
    item.unlimitedSessions ? Infinity : item.sessions * (item.perChild ? Math.max(1, kids) : 1);
  const sessions = (item: Plan) => {
    const line = item.items?.find(({ kind }) => kind === "one_to_one");
    return line ? itemText(locale, t, line) : sessionsText(locale, t, item);
  };
  const unlimited = from.items?.find(({ kind }) => kind === "unlimited_one_to_one");
  if (total(to) < total(from) && from.unlimitedSessions) {
    if (unlimited) list.push(itemText(locale, t, unlimited));
  } else if (total(to) < total(from)) {
    list.push(
      fill(c.loseSessions, {
        from: sessions(from),
        to: sessions(to),
      }),
    );
  }
  if (from.teacherReview && !to.teacherReview) list.push(c.loseReview);
  const say = (item: PlanItem) => itemText(locale, t, item);
  const lessThan = (a: string, b: string) => [a, b].join(locale === "ar" ? " ← " : " → ");
  for (const { had, left } of lostTime(from.items ?? [], to.items ?? []))
    list.push(left ? lessThan(say(had), say(left)) : say(had));
  // The lines a platform admin wrote, of which the smaller plan has less or nothing
  for (const item of from.items ?? []) {
    if (isTime(item) || (item.kind && !ONLY_LINES.test(item.kind))) continue;
    // The same limit without an end is more, not a loss
    if (item.kind && to.items?.some(({ kind }) => kind === `unlimited_${item.kind}`)) continue;
    const left = to.items?.find(({ label }) => label.en === item.label.en);
    if (!left) list.push(say(item));
    else if (item.count !== null && left.count !== null && left.count < item.count)
      list.push(lessThan(say(item), say(left)));
  }
  return list;
}

const NOTHING: Picked = {
  planets: {},
  oneToOne: 0,
  groupSessions: 0,
  teacherReview: false,
  levelUp: false,
};
/** The minutes a planet starts with. */
export const FIRST_MINUTES = 30;

/** Where changing a custom plan starts: what the family has, or nothing. */
export function picksOf(plan: Plan | undefined): Picked {
  if (!plan) return NOTHING;
  if (plan.picked) return plan.picked;
  // From before there were minutes: it had no limits
  const { trackList, sessions } = plan;
  const had = PLANETS.filter((planet) =>
    planet === "character" || planet === "story"
      ? trackList.includes("stories")
      : trackList.includes(planet),
  );
  return {
    planets: Object.fromEntries(had.map((planet) => [planet, FIRST_MINUTES])),
    oneToOne: sessions,
    groupSessions: 0,
    teacherReview: true,
    levelUp: true,
  };
}

/** A plan with none of these has nothing to pay for. */
export const hasPicked = ({ planets, oneToOne, groupSessions }: Picked) =>
  Object.keys(planets).length > 0 || oneToOne > 0 || groupSessions > 0;

/** The custom plan's price in cents, as the API works it out. */
export function customPrice(
  rates: CustomRates,
  picked: Picked,
  { children, discount, months }: { children: number; discount: number; months: number },
) {
  const planets = PLANETS.flatMap((planet) => {
    const minutes = picked.planets[planet];
    if (!minutes) return [];
    const { planetCents, minutesCents } = rates.planets[planet];
    return [{ planet, minutes, cents: planetCents + (minutes / MINUTES_STEP) * minutesCents }];
  });
  const oneToOne = picked.oneToOne * rates.oneToOneCents;
  const groupSessions = picked.groupSessions * rates.groupCents;
  const teacherReview = picked.teacherReview ? rates.reviewCents : 0;
  const levelUp = picked.levelUp ? rates.levelUpCents : 0;
  const oneChild =
    rates.childCents +
    planets.reduce((sum, { cents }) => sum + cents, 0) +
    oneToOne +
    groupSessions +
    teacherReview +
    levelUp;
  const subtotal = children * oneChild;
  const saved = Math.round((subtotal * discount) / 100);
  const total = subtotal - saved;
  return {
    planets,
    oneToOne,
    groupSessions,
    teacherReview,
    levelUp,
    oneChild,
    subtotal,
    saved,
    total,
    billed: total * months,
  };
}

/** The least a custom plan with a planet costs a month. */
export const customFrom = (rates: CustomRates) =>
  rates.childCents +
  Math.min(
    ...PLANETS.map((name) => rates.planets[name].planetCents + rates.planets[name].minutesCents),
  );

const EXTRAS = ["teacherReview", "levelUp"] as const;

/** The plan in an address, such as "key=family&cycle=monthly": never a price. */
export function planToSearch(plan: PlanChoice): string {
  const search = new URLSearchParams({ key: plan.key, cycle: plan.cycle });
  if (plan.planets) {
    search.set("children", String(plan.children));
    search.set(
      "planets",
      Object.entries(plan.planets)
        .map((pair) => pair.join("-"))
        .join("."),
    );
    search.set("oneToOne", String(plan.oneToOne));
    search.set("group", String(plan.groupSessions));
    search.set("extras", EXTRAS.filter((name) => plan[name]).join("."));
  }
  return search.toString();
}

/** The plan an address asks for; undefined when it makes no sense. The API checks it again. */
export function planFromSearch(search: URLSearchParams): PlanChoice | undefined {
  const key = search.get("key") ?? "";
  const cycle = CYCLES.find((item) => item === search.get("cycle"));
  if (!KEY.test(key) || !cycle) return undefined;
  // A custom plan without its picks is an old one, paid again
  if (key !== "custom" || !search.has("planets")) return { key, cycle };
  const whole = (text: string | null | undefined) =>
    text && /^\d{1,3}$/.test(text) ? Number(text) : NaN;
  const asked = new Map(
    (search.get("planets") ?? "").split(".").map((pair) => {
      const [planet, minutes] = pair.split("-");
      return [planet, whole(minutes)] as const;
    }),
  );
  const planets = Object.fromEntries(
    PLANETS.flatMap((planet) => {
      const minutes = asked.get(planet);
      return minutes === undefined ? [] : [[planet, minutes]];
    }),
  );
  const extras = (search.get("extras") ?? "").split(".");
  const children = whole(search.get("children"));
  const picked: Picked = {
    planets,
    oneToOne: whole(search.get("oneToOne")),
    groupSessions: whole(search.get("group")),
    teacherReview: extras.includes("teacherReview"),
    levelUp: extras.includes("levelUp"),
  };
  const numbers = [children, picked.oneToOne, picked.groupSessions, ...Object.values(planets)];
  const steps = Object.values(planets).every(
    (minutes) => minutes > 0 && minutes % MINUTES_STEP === 0,
  );
  if (!steps || numbers.some(Number.isNaN) || children < 1 || !hasPicked(picked)) return undefined;
  return { key, cycle, children, ...picked };
}

/** The choice that asks for a plan the family already has. */
export const choiceOf = ({ key, cycle, children, picked }: Plan): PlanChoice =>
  key === "custom" && picked ? { key, cycle, children, ...picked } : { key, cycle };

/** "$19 / month": the amount and how often, apart, because they are drawn in two sizes. */
export const priceParts = (locale: Locale, t: Words, plan: Plan) => ({
  amount: formatMoney(locale, plan.priceCents, false),
  per: t.per[plan.cycle],
});

/** How much a whole year costs less than twelve months. */
export const yearlySaving = (plan: { monthlyCents: number }, yearlyCents: number) =>
  plan.monthlyCents * 12 - yearlyCents;

/** The most a year saves on any plan, in percent of twelve months at its full price. */
export const bestSaving = (
  plans: { monthlyCents: number; fullMonthlyCents?: number; yearlyCents: number }[],
) =>
  Math.max(
    0,
    ...plans.map(({ monthlyCents, fullMonthlyCents = monthlyCents, yearlyCents }) =>
      fullMonthlyCents > 0 ? Math.round(100 - (100 * yearlyCents) / (12 * fullMonthlyCents)) : 0,
    ),
  );

/** The same for the plans bigger than the family's. undefined: there is none, or its plan is about to stop. */
export function upgradeSaving(
  plans: Catalog["plans"],
  subscription: Subscription | null,
): number | undefined {
  if (!subscription || isStopping(subscription)) return undefined;
  const { key, cycle, monthlyCents } = subscription.plan;
  // By the full prices of now: a sale, or what the family paid once, makes no plan bigger or smaller
  const full = (offer: Catalog["plans"][number]) => offer.fullMonthlyCents ?? offer.monthlyCents;
  const own = plans.find((offer) => offer.key === key);
  const size = own ? full(own) : monthlyCents;
  const bigger = plans.filter((offer) => full(offer) > size);
  if (bigger.length === 0) return undefined;
  // A family that pays for a year saves it already
  return cycle === "yearly" ? 0 : bestSaving(bigger);
}

/** A number in the page's language. */
export const count = (locale: Locale, value: number) => formatNumber(locale, value);
