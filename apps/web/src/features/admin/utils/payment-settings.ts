import { apiRequest } from "@/shared/api/client";

// The PayPal business account that gets the parents' money (docs/contracts/admin-payments.md). The
// secret is only ever sent: the API never gives it back.

/** mock: nothing leaves the server. sandbox: PayPal's test accounts. live: real money. */
export type PaymentMode = "off" | "mock" | "sandbox" | "live";
/** Who sells the plans, as it is on the receipts. */
export const COMPANY_FIELDS = [
  "name",
  "registrationNumber",
  "taxNumber",
  "address",
  "email",
] as const;
export type CompanyField = (typeof COMPANY_FIELDS)[number];
export type Company = Record<CompanyField, string>;
export type PaymentAccount = {
  version: number;
  mode: PaymentMode;
  /** What this server may use: only the live site takes real money. */
  modes: PaymentMode[];
  clientId: string | null;
  hasSecret: boolean;
  hasWebhook: boolean;
  cards: boolean;
  company?: Record<CompanyField, string | null> | null;
  /** The company's bank account is in PayPal, as an admin said. Its number is never kept here. */
  bankAdded?: boolean;
  /** How many families have a saved card or PayPal account. */
  savedMethods: number;
};
export type PaymentDraft = {
  mode: PaymentMode;
  clientId: string;
  clientSecret: string;
  cards: boolean;
  company: Company;
  bankAdded: boolean;
};
export type PaymentProblem = "missing" | "shape" | "email";

const KEY = /^[\w-]{20,200}$/;
/** Whether payments go through PayPal. */
export const usesPayPal = (mode: PaymentMode) => mode === "sandbox" || mode === "live";

/** Where PayPal sends its messages. null: it cannot reach this address, such as a laptop's. */
export function webhookUrl(apiBase: string, origin: string): string | null {
  const url = new URL(apiBase.replace(/\/$/, "") + "/api/v1/webhooks/paypal", origin);
  return url.protocol === "https:" ? url.href : null;
}

/** What is missing or wrong in the payment account. */
export function problemsOf(saved: PaymentAccount, draft: PaymentDraft) {
  const id = draft.clientId.trim();
  const secret = draft.clientSecret.trim();
  const needed = usesPayPal(draft.mode);
  // The saved secret belongs to the saved client id
  const hasSecret = saved.hasSecret && id === (saved.clientId ?? "");
  const problems: Partial<Record<"clientId" | "clientSecret" | "email", PaymentProblem>> = {};
  const email = draft.company.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) problems.email = "email";
  if (id ? !KEY.test(id) : needed) problems.clientId = id ? "shape" : "missing";
  if (secret ? !KEY.test(secret) : needed && !hasSecret)
    problems.clientSecret = secret ? "shape" : "missing";
  return problems;
}

/** The company's fields, empty where nothing is saved. */
export const companyOf = (saved: PaymentAccount) =>
  Object.fromEntries(
    COMPANY_FIELDS.map((field) => [field, saved.company?.[field] ?? ""]),
  ) as Company;

/** What the company still has to do before it can take real money, in the order of the page. */
export const stepsDone = (saved: PaymentAccount) => ({
  company: Boolean(saved.company?.name && saved.company.address),
  bank: Boolean(saved.bankAdded),
  keys: Boolean(saved.clientId && saved.hasSecret),
  on: saved.mode === "live",
});

/** Whether the saved cards and PayPal accounts stop working: they belong to one business account. */
export const movesAccount = (saved: PaymentAccount, draft: PaymentDraft) =>
  usesPayPal(draft.mode) &&
  (draft.clientId.trim() !== (saved.clientId ?? "") ||
    (saved.mode !== "off" && saved.mode !== draft.mode));

/** The payment account as the API takes it. */
export const bodyOf = (saved: PaymentAccount, draft: PaymentDraft) => ({
  version: saved.version,
  mode: draft.mode,
  clientId: draft.clientId.trim() || null,
  clientSecret: draft.clientSecret.trim() || null,
  cards: draft.cards,
  company: Object.fromEntries(
    COMPANY_FIELDS.map((field) => [field, draft.company[field].trim() || null]),
  ),
  bankAdded: draft.bankAdded,
  webhookUrl: usesPayPal(draft.mode)
    ? webhookUrl(String(import.meta.env.VITE_API_BASE_URL ?? ""), window.location.origin)
    : null,
});

const path = "/api/v1/admin/payments";
/** Reads the payment account. */
export const getPaymentAccount = (token: string) => apiRequest<PaymentAccount>(path, { token });
/** Asks PayPal whether it knows the keys. Nothing is saved. */
export const checkPaymentAccount = (token: string, body: ReturnType<typeof bodyOf>) =>
  apiRequest<object>(path + "/check", { token, method: "POST", body });
