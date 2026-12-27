import { type Locale } from "@/shared/i18n/config";
import { formatNumber } from "@/shared/i18n/format";
import { apiRequest } from "@/shared/api/client";

// Parents and their plans: POST /api/v1/admin/subscriptions/search (docs/contracts/
// admin-subscriptions.md). The search is sent in the body, never in an address.

/** "free", "custom", or the key of a plan: a platform admin can add and delete plans. */
export type AccountType = string;
export type PlanText = { en: string; ar: string };
export type Cycle = "monthly" | "six_months" | "yearly";
export type Provider = "card" | "paypal";
export type UsedCoupon = { code: string; percent: number };
export type AccountRow = {
  id: string;
  name: string | null;
  type: AccountType;
  /** null: no plan. */
  state: "active" | "trialing" | "past_due" | "cancelled" | "paused" | "granted" | null;
  /** The first payment of the plan that is open, and the coupon on it. One of 100% took no money. */
  activated?: { at: string; coupon: UsedCoupon | null } | null;
  /** What is taken next, after its coupon. null: nothing is. */
  nextPayment?: { at: string; amount: number; currency: string } | null;
  /** When the money of this plan began to come in. null: none has, such as in a free trial. */
  paymentStartedAt: string | null;
  /** What one payment takes, in the currency's smallest unit. null: not known. */
  pays: { amount: number; currency: string; cycle: Cycle | null } | null;
  /** Whether money came in for the time that is open now. */
  paying?: boolean;
  /** Taken off the next payment. */
  nextCoupon?: UsedCoupon | null;
  /** What the next payment is taken from, already shortened: "Visa •••• 1234". */
  method: { provider: Provider; brand: string | null; label: string } | null;
  payer: { type: "parent"; name: string | null } | null;
  /** The latest one. */
  receipt: {
    number: string;
    paidAt: string;
    refunded: boolean;
    /** What was really charged: 0 when a coupon covered all of it. */
    amount?: number | null;
    currency?: string | null;
    coupon?: UsedCoupon | null;
  } | null;
};
export type Totals = { accounts: number; onPlan: number; types: Record<AccountType, number> };
export type PlanNames = Record<AccountType, PlanText>;
export type AccountPage = {
  /** Its `types` are free, every plan there is, and a deleted one while somebody has it. */
  totals: Totals;
  /** Of those on a plan, the ones money came in from. */
  paying?: { total: number; types: Record<AccountType, number> };
  names?: PlanNames;
  items: AccountRow[];
  total: number;
  pages: number;
  timeZone: string;
};
export type AccountFilters = { type: AccountType | ""; page: number };

const TYPE = /^(free|starter|family|family_plus|custom|plan_[0-9a-f]{8})$/;

/** The type and page of an address. Anything else in it counts as not given. */
export function readFilters(address: string): AccountFilters {
  const params = new URLSearchParams(address);
  const asked = params.get("type") ?? "";
  const type = TYPE.test(asked) ? asked : "";
  const page = params.get("page") ?? "";
  return { type, page: /^[1-9]\d{0,4}$/.test(page) ? Number(page) : 1 };
}

/** The filters as the end of an address. */
export function writeFilters({ type, page }: AccountFilters): string {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? "?" + text : "";
}

/** Finds the subscriptions that fit. */
export const searchAccounts = (token: string, body: object) =>
  apiRequest<AccountPage>("/api/v1/admin/subscriptions/search", { token, method: "POST", body });

/** How many decimals the currency has. */
const digitsOf = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
/** How many of the smallest unit make one: 100 cents, 1,000 fils. */
export const minorUnit = (currency: string) => 10 ** digitsOf(currency);

/** An amount in its own currency, with decimals only when it is not whole. */
export function formatAmount(locale: Locale, amount: number, currency: string): string {
  // Left to right, also inside Arabic text
  const digits = digitsOf(currency);
  const unit = minorUnit(currency);
  const number = formatNumber(locale, Math.abs(amount) / unit, {
    minimumFractionDigits: amount % unit === 0 ? 0 : digits,
    maximumFractionDigits: digits,
  });
  const sign = amount < 0 ? "−" : "";
  if (currency !== "USD") return `⁦${sign}${number} ${currency}⁩`;
  return locale === "ar" ? `⁦${sign}${number} $⁩` : `${sign}$${number}`;
}
