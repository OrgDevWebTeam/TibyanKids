import { type Locale } from "@/i18n/config";
import { formatDate, formatNumber, plural } from "@/i18n/format";
import { type Dictionary } from "@/i18n/locale-data";
import { formatMoney } from "./money";
import {
  type Catalog,
  type Cycle,
  type Plan,
  type PlanChoice,
  type PlanKey,
  type PlanOffer,
  type Subscription,
  type Track,
  TRACKS,
} from "./subscription-api";

type Words = Dictionary["subscription"];

/** Fills `{name}` slots in dictionary text. */
function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => values[name] ?? slot);
}

const KEYS: readonly PlanKey[] = ["starter", "family", "family_plus", "custom"];
const CYCLES: readonly Cycle[] = ["monthly", "six_months", "yearly"];

/** "18 December 2026", "18 ديسمبر 2026" */
export function longDay(locale: Locale, iso: string): string {
  const options = { day: "numeric", month: "long", year: "numeric" } as const;
  return locale === "en"
    ? new Intl.DateTimeFormat("en-GB", options).format(new Date(iso))
    : formatDate(locale, new Date(iso), options);
}

/** "Family, monthly" */
export const planLabel = (t: Words, plan: { key: PlanKey; cycle: Cycle }) =>
  fill(t.planLabels[plan.cycle], { plan: t.names[plan.key] });

/** "4 live sessions a month per child" */
export const sessionsText = (locale: Locale, t: Words, plan: PlanOffer) =>
  plural(locale, plan.sessions, plan.perChild ? t.features.sessionsPerChild : t.features.sessions);

/** "2 learning tracks", "All 4 learning tracks" */
export const tracksText = (locale: Locale, t: Words, plan: PlanOffer) =>
  plan.tracks >= TRACKS.length
    ? t.features.allTracks
    : plural(locale, plan.tracks, t.features.tracks);

/** The three lines of a plan's card. */
export const planFeatures = (locale: Locale, t: Words, plan: PlanOffer): string[] => [
  plural(locale, plan.children, t.features.upToChildren),
  plan.teacherReview ? t.features.allTracksAndReview : tracksText(locale, t, plan),
  sessionsText(locale, t, plan),
];

/** The same lines for the plan a family has: a custom one names its tracks. */
export const includedIn = (locale: Locale, t: Words, plan: Plan): string[] =>
  plan.key === "custom"
    ? [
        plural(locale, plan.children, t.features.children),
        plan.trackList.map((track) => t.custom.tracks[track]).join(locale === "ar" ? "، " : ", "),
        ...(plan.sessions > 0 ? [sessionsText(locale, t, plan)] : []),
      ]
    : planFeatures(locale, t, plan);

/** The one plan the page recommends: it covers every child and track. */
const RECOMMENDED: PlanKey = "family";

/** Never to a family that already has this plan or a bigger one. */
export const isRecommended = (offer: PlanOffer, now?: Plan) =>
  offer.key === RECOMMENDED && (!now || now.monthlyCents < offer.monthlyCents);

/** A plan that can change in place. The others are paid now, so they go to the checkout. */
export const changesHere = (subscription: Subscription | null) =>
  subscription?.status === "active" || subscription?.status === "trialing";

/** Cancelled, or about to pause: it goes on first, then it can change. */
export const isStopping = (subscription: Subscription | null) =>
  subscription?.status === "cancelled" || Boolean(subscription?.pausesAt);

/** What a family with `kids` children loses when it moves from one plan to a smaller one. */
export function losses(locale: Locale, t: Words, from: Plan, to: Plan, kids: number): string[] {
  const c = t.change;
  const plan = t.names[to.key];
  const list: string[] = [];
  if (to.tracks < from.tracks) list.push(plural(locale, from.tracks - to.tracks, c.loseTracks));
  if (kids > to.children) {
    list.push(
      fill(c.loseChildren, {
        plan,
        have: plural(locale, kids, t.features.children),
        covers: plural(locale, to.children, t.features.children),
      }),
    );
  }
  // For the children the family has now, so "2 in all" and "4 for each" can be compared
  const total = (item: Plan) => item.sessions * (item.perChild ? Math.max(1, kids) : 1);
  if (total(to) < total(from)) {
    list.push(
      fill(c.loseSessions, {
        from: sessionsText(locale, t, from),
        to: sessionsText(locale, t, to),
      }),
    );
  }
  if (from.teacherReview && !to.teacherReview) list.push(c.loseReview);
  return list;
}

/** The custom plan's price in cents: each amount is a month's, except `billed`, one payment's. */
export function customPrice(
  rates: Catalog["custom"],
  choice: { tracks: number; children: number; sessions: number; discount: number; months: number },
) {
  const tracksCost = choice.tracks * choice.children * rates.trackCents;
  const sessionsCost = choice.sessions * rates.sessionCents;
  const subtotal = tracksCost + sessionsCost;
  const saved = Math.round((subtotal * choice.discount) / 100);
  const total = subtotal - saved;
  return { tracksCost, sessionsCost, subtotal, saved, total, billed: total * choice.months };
}

/** The plan in an address, such as "key=family&cycle=monthly": never a price. */
export function planToSearch(plan: PlanChoice): string {
  const search = new URLSearchParams({ key: plan.key, cycle: plan.cycle });
  if (plan.key === "custom") {
    search.set("tracks", (plan.tracks ?? []).join("."));
    search.set("children", String(plan.children));
    search.set("sessions", String(plan.sessions));
  }
  return search.toString();
}

/** The plan an address asks for; undefined when it makes no sense. The API checks it again. */
export function planFromSearch(search: URLSearchParams): PlanChoice | undefined {
  const key = KEYS.find((item) => item === search.get("key"));
  const cycle = CYCLES.find((item) => item === search.get("cycle"));
  if (!key || !cycle) return undefined;
  if (key !== "custom") return { key, cycle };
  const asked = (search.get("tracks") ?? "").split(".");
  const tracks = TRACKS.filter((track: Track) => asked.includes(track));
  const children = Number(search.get("children"));
  const sessions = Number(search.get("sessions"));
  if (tracks.length === 0 || !Number.isInteger(children) || !Number.isInteger(sessions)) {
    return undefined;
  }
  return children > 0 && sessions >= 0 ? { key, cycle, tracks, children, sessions } : undefined;
}

/** The choice that asks for a plan the family already has. */
export const choiceOf = (plan: Plan): PlanChoice =>
  plan.key === "custom"
    ? {
        key: plan.key,
        cycle: plan.cycle,
        tracks: plan.trackList,
        children: plan.children,
        sessions: plan.sessions,
      }
    : { key: plan.key, cycle: plan.cycle };

/** "$19 / month": the amount and how often, apart, because they are drawn in two sizes. */
export const priceParts = (locale: Locale, t: Words, plan: Plan) => ({
  amount: formatMoney(locale, plan.priceCents, false),
  per: t.per[plan.cycle],
});

/** How much a whole year costs less than twelve months. */
export const yearlySaving = (plan: { monthlyCents: number }, yearlyCents: number) =>
  plan.monthlyCents * 12 - yearlyCents;

export const count = (locale: Locale, value: number) => formatNumber(locale, value);
