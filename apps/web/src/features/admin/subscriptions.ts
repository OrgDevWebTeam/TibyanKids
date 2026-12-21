import { type Locale } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import { apiRequest } from "@/lib/api/client";

// Parents and their plans: POST /api/v1/admin/subscriptions/search (docs/contracts/
// admin-subscriptions.md). To read only. The search is sent in the body, never in an address.

export const ACCOUNT_TYPES = ["free", "starter", "family", "family_plus", "custom"] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
export type Cycle = "monthly" | "six_months" | "yearly";
export type Provider = "card" | "paypal" | "google_pay" | "apple_pay";
export type AccountRow = {
  id: string;
  name: string | null;
  type: AccountType;
  /** null: no plan. */
  state: "active" | "trialing" | "past_due" | "cancelled" | "paused" | null;
  /** When the payments of this plan began. null: free, or still in the free trial. */
  paymentStartedAt: string | null;
  /** What one payment takes, in the currency's smallest unit. null: not known. */
  pays: { amount: number; currency: string; cycle: Cycle | null } | null;
  /** What the next payment is taken from, already shortened: "Visa •••• 1234". */
  method: { provider: Provider; brand: string | null; label: string } | null;
  payer: { type: "parent"; name: string | null } | null;
  /** The latest one. */
  receipt: { number: string; paidAt: string; refunded: boolean } | null;
};
export type Totals = { accounts: number; onPlan: number; types: Record<AccountType, number> };
export type AccountPage = {
  totals: Totals;
  items: AccountRow[];
  total: number;
  pages: number;
  timeZone: string;
};
export type AccountFilters = { type: AccountType | ""; page: number };

/** The type and page of an address. Anything else in it counts as not given. */
export function readFilters(address: string): AccountFilters {
  const params = new URLSearchParams(address);
  const type = ACCOUNT_TYPES.find((name) => name === params.get("type")) ?? "";
  const page = params.get("page") ?? "";
  return { type, page: /^[1-9]\d{0,4}$/.test(page) ? Number(page) : 1 };
}

export function writeFilters({ type, page }: AccountFilters): string {
  const params = new URLSearchParams();
  if (type) params.set("type", type);
  if (page > 1) params.set("page", String(page));
  const text = params.toString();
  return text ? "?" + text : "";
}

export const searchAccounts = (token: string, body: object) =>
  apiRequest<AccountPage>("/api/v1/admin/subscriptions/search", { token, method: "POST", body });

/** The card inside a wallet's label: "Google Pay (Visa •••• 1234)". Any other label is as it is. */
export const methodLabel = (label: string) => /\((.+)\)$/.exec(label)?.[1] ?? label;

const digitsOf = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;
/** How many of the smallest unit make one: 100 cents, 1,000 fils. */
export const minorUnit = (currency: string) => 10 ** digitsOf(currency);

/**
 * An amount in its own currency, with decimals only when it is not whole: "$19", "12 JOD", and
 * "1.250 JOD", because a dinar has 1,000 fils. Left to right inside Arabic text.
 */
export function formatAmount(locale: Locale, amount: number, currency: string): string {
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
