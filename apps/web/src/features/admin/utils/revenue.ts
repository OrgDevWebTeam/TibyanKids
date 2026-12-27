import { type Locale } from "@/shared/i18n/config";
import { formatDate } from "@/shared/i18n/format";
import { apiRequest } from "@/shared/api/client";

// The platform's revenue: GET /api/v1/admin/revenue (docs/contracts/admin-revenue.md). Every day is
// the platform's and comes from the API as YYYY-MM-DD; nothing here asks the browser what day it is.

export type Days = { from: string; to: string };
export const NAMED = ["week", "month", "year"] as const;
export type Choice = { period: "all" | (typeof NAMED)[number] } | Days;
export type Values = {
  revenue: number;
  newUsers: number;
  subscribedUsers: number;
  payments: number;
};
export type Point = Days & { amount: number };
export type Revenue = {
  period: "all" | "week" | "month" | "year" | "custom";
  range: Days;
  today: string;
  currency: string;
  /** Payments are only tried out here: these are test payments, and no real money. */
  test: boolean;
  openedOn: string | null;
  values: Values;
  comparison: (Days & { label: "week" | "dates" | "months"; values: Values | null }) | null;
  grouping: "day" | "week" | "month";
  points: Point[];
  lastIsOpen: boolean;
  empty: boolean;
  hasRevenue: boolean;
  /** What coupons took off in these dates. It is in none of the numbers. */
  coupons?: { payments: number; free: number; off: number; charged: number };
  otherCurrencies: { currency: string; payments: number; amount: number }[];
  unknownPayments: number;
};

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The period of an address. Anything it does not know is all time; the API checks the rest. */
export function readChoice(address: string): Choice {
  const params = new URLSearchParams(address);
  const [from, to] = [params.get("from") ?? "", params.get("to") ?? ""];
  if (DAY.test(from) && DAY.test(to)) return { from, to };
  return { period: NAMED.find((name) => name === params.get("period")) ?? "all" };
}

/** The chosen days as the end of an address. */
export function writeChoice(choice: Choice): string {
  if ("from" in choice) return `?from=${choice.from}&to=${choice.to}`;
  return choice.period === "all" ? "" : "?period=" + choice.period;
}

/** Reads the revenue of the chosen days. */
export const getRevenue = (token: string, choice: Choice) =>
  apiRequest<Revenue>("/api/v1/admin/revenue" + writeChoice(choice), { token });

export const RECORD_TYPES = [
  "start",
  "renewal",
  "upgrade",
  "switch",
  "due",
  "resume",
  "refund",
] as const;
/** A payment, or a refund with an amount below zero. */
export type MoneyRecord = {
  id: string;
  at: string;
  type: (typeof RECORD_TYPES)[number];
  amount: number;
  plan: string;
  /** What the plan was called when it was bought. */
  planName?: { en: string; ar: string };
  receipt: string | null;
  paidWith: string | null;
  coupon?: { code: string; percent: number; offCents: number } | null;
  /** null: the family deleted its account. */
  customer: string | null;
  /** What can be given back of a payment, in cents. */
  refund?: { paymentId: string; left: number; refunded: number; waiting: number | null } | null;
};
export type Refundable = MoneyRecord & { refund: NonNullable<MoneyRecord["refund"]> };
/** Whether money is left to give back. */
export const isRefundable = (row: MoneyRecord): row is Refundable => (row.refund?.left ?? 0) > 0;

/** "12.50" in cents, or null when it is not an amount up to `most`. */
export function centsOf(text: string, most: number): number | null {
  const typed = text.trim().replace(",", ".");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(typed)) return null;
  const cents = Math.round(Number(typed) * 100);
  return cents > 0 && cents <= most ? cents : null;
}
export type MoneyRecords = {
  items: MoneyRecord[];
  currency: string;
  timeZone: string;
  total: number;
  pages: number;
  limit: number;
};
/** Reads the payments of these days, page by page. */
export const getPayments = (token: string, { from, to }: Days, page: number) =>
  apiRequest<MoneyRecords>(
    `/api/v1/admin/revenue/payments?from=${from}&to=${to}${page > 1 ? "&page=" + page : ""}`,
    { token },
  );

// The most the API takes: ten years
const MAX_DAYS = 3660;
/** A date that is still being typed starts with a year such as 0002. */
const isWhole = (day: string) => day >= "2000";
/** Whether both dates are whole. */
export const isPeriod = ({ from, to }: Days) => isWhole(from) && isWhole(to);

/** What is wrong with two chosen days. `today` is the platform's, once it is known. */
export function dayProblem(
  { from, to }: Days,
  today?: string,
): "future" | "reversed" | "long" | null {
  if (today && (from > today || to > today)) return "future";
  if (!isPeriod({ from, to })) return null;
  if (to < from) return "reversed";
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 >= MAX_DAYS ? "long" : null;
}

/** A day as text. It is read in UTC, so it stays that day for every reader. */
export const showDay = (
  locale: Locale,
  day: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" },
) =>
  formatDate(locale, new Date(day + "T00:00:00Z"), { timeZone: "UTC", ...options })
    // "6 Dec", day first in both languages, as the design writes it
    .replace(/^([A-Za-z]+) (\d{1,2})(, (\d{4}))?$/, (_all, month, date, _comma, year) =>
      [date, month, year].filter(Boolean).join(" "),
    );

/** "1–6 Dec 2026", "1 Sep – 30 Nov 2026" or "1 Dec 2025 – 5 Jan 2026". */
export function showRange(locale: Locale, { from, to }: Days, withYear = true): string {
  const full: Intl.DateTimeFormatOptions = {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
  };
  const end = showDay(locale, to, full);
  if (from === to) return end;
  if (from.slice(0, 7) === to.slice(0, 7))
    return showDay(locale, from, { day: "numeric" }) + "–" + end;
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return showDay(locale, from, sameYear ? undefined : full) + " – " + end;
}

/** "Jun–Aug", or with the year when they are not all of `year`. */
export function showMonths(locale: Locale, { from, to }: Days, year: string): string {
  const one = (day: string) =>
    showDay(locale, day, {
      month: "short",
      ...(day.slice(0, 4) === year ? {} : { year: "numeric" }),
    });
  return from.slice(0, 7) === to.slice(0, 7) ? one(from) : one(from) + "–" + one(to);
}

/** How a number moved from the period before; none when there is nothing to divide by. */
export const growth = (now: number, before: number): number | null =>
  before > 0 ? (now - before) / before : null;

/** The lines of the vertical axis: round steps that hold every amount. */
export function axisOf(amounts: number[], unit: number): number[] {
  // One whole of the currency at least, so a step is never a part of a cent
  const top = Math.max(0, ...amounts);
  const bottom = Math.min(0, ...amounts);
  const rough = Math.max((top - bottom) / 4, unit);
  const power = 10 ** Math.floor(Math.log10(rough / unit));
  const step = [1, 2, 5, 10].map((n) => n * power * unit).find((n) => n >= rough) ?? rough;
  const lines = [];
  for (let line = Math.floor(bottom / step); line * step < top || line <= 0; line += 1)
    lines.push(line * step);
  lines.push((lines.at(-1) ?? 0) + step);
  return lines;
}

/** Which points get a label under them, so that at most `most` do, evenly and with the first. */
export function labelled(count: number, most: number): number[] {
  const every = Math.max(1, Math.ceil(count / most));
  return Array.from({ length: Math.ceil(count / every) }, (_, i) => i * every);
}
