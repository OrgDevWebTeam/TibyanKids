import { type Locale } from "@/i18n/config";
import { type ApiResult, apiRequest } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// The family's plan and its payments (docs/contracts/subscription.md). Every price comes from the
// API: the page never has one of its own. PayPal keeps the account and the card; the app only gets
// the account's shortened email, or the card's brand and last digits.

export const TRACKS = ["quran", "arabic", "faith", "stories"] as const;
export type Track = (typeof TRACKS)[number];
export type PlanKey = "starter" | "family" | "family_plus" | "custom";
export type Cycle = "monthly" | "six_months" | "yearly";

/** What the family chooses. The last three are the custom plan's. */
export type PlanChoice = {
  key: PlanKey;
  cycle: Cycle;
  tracks?: Track[];
  children?: number;
  sessions?: number;
};

/** What a plan gives. Amounts are in cents. */
export type PlanOffer = {
  key: PlanKey;
  monthlyCents: number;
  children: number;
  tracks: number;
  sessions: number;
  /** Whether `sessions` is for each child, or for the whole family. */
  perChild: boolean;
  teacherReview: boolean;
};

export type Plan = PlanOffer & { cycle: Cycle; priceCents: number; trackList: Track[] };

export type Catalog = {
  plans: (PlanOffer & { yearlyCents: number })[];
  custom: { trackCents: number; sessionCents: number; maxChildren: number; maxSessions: number };
  cycles: { key: Cycle; months: number; discount: number; customOnly: boolean }[];
};

export type Subscription = {
  status: "trialing" | "active" | "past_due" | "cancelled" | "paused";
  plan: Plan;
  /** A smaller plan that starts at `periodEnd`. */
  pendingPlan: Plan | null;
  // ISO times
  periodStart: string;
  periodEnd: string;
  trial: boolean;
  /** Set while a pause is planned and has not started. */
  pausesAt: string | null;
  pausedFrom: string | null;
  resumesAt: string | null;
  nextPaymentAt: string | null;
  nextPaymentCents: number | null;
};

export type Wallet = "google_pay" | "apple_pay";

export type PaymentMethod = {
  id: string;
  provider: "paypal" | "card" | Wallet;
  /** "sa•••@example.com", "Visa •••• 1234" or "Google Pay (Visa •••• 1234)" */
  label: string;
  /** A card's only: PayPal's name for its brand ("VISA"), and its last month ("2030-12"). */
  brand: string | null;
  expiry: string | null;
  isDefault: boolean;
};

/** What a pretend card shows as. Never its number. */
export type TestCard = {
  brand: "VISA" | "MASTERCARD" | "AMEX" | "DISCOVER";
  last_digits: string;
  /** "2030-12" */
  expiry: string;
};

export type BillingDetails = {
  name: string;
  email: string;
  street: string;
  city: string;
  country: string;
};

export type Billing = {
  /** off: nothing can be bought yet. test: no real money moves. */
  payments: "off" | "test" | "live";
  /** Null: no cards. `clientId` is for PayPal's card fields; null is the API's pretend PayPal. */
  cards: { clientId: string | null } | null;
  /** The pretend wallets of the API's pretend payments; none with the real PayPal. */
  wallets: Wallet[];
  trialDays: number;
  subscription: Subscription | null;
  /** PayPal has not said yet how a payment ended. */
  paymentPending: boolean;
  methods: PaymentMethod[];
  details: BillingDetails | null;
};

export type Payment = {
  id: string;
  kind: "start" | "upgrade" | "switch" | "due" | "resume" | "renewal";
  status: "pending" | "paid" | "failed" | "refunded";
  date: string;
  plan: Plan;
  amountCents: number;
  refundedCents: number;
  receiptNumber: string | null;
  paidWith: string | null;
  billedTo: string | null;
};

/** What a change would cost and when, before the parent says yes. */
export type Quote = {
  kind: "start" | "trial" | "upgrade" | "switch" | "scheduled" | "due" | "resume";
  plan: Plan;
  todayCents: number;
  creditCents: number;
  unusedDays: number;
  startsAt: string;
  nextPaymentAt: string;
  nextPaymentCents: number;
};

/** The answer to every change. `payment` is null when nothing is paid today. */
export type BillingAnswer = Billing & {
  payment?: Payment | null;
  /** The method `finishMethod` saved. */
  methodId?: string;
};

export type CancelReason =
  "too_expensive" | "not_used" | "missing_something" | "not_working" | "other";

const ROOT = "/api/v1/families/me/subscription";

type Method = "GET" | "POST" | "PUT" | "DELETE";

async function send<T>(
  path = "",
  method: Method = "GET",
  body?: Record<string, unknown>,
): Promise<ApiResult<T>> {
  const session = getSession();
  if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
  return apiRequest<T>(`${ROOT}${path}`, { method, token: session.token, body });
}

export const getBilling = () => send<Billing>();
export const getCatalog = () => send<Catalog>("/plans");

export async function getPayments(): Promise<ApiResult<Payment[]>> {
  const result = await send<{ payments: Payment[] }>("/payments");
  return result.ok ? { ok: true, data: result.data.payments } : result;
}

export async function getQuote(plan: PlanChoice): Promise<ApiResult<Quote>> {
  const result = await send<{ quote: Quote }>("/quote", "POST", { plan });
  return result.ok ? { ok: true, data: result.data.quote } : result;
}

/**
 * Buys or changes the plan. `requestId` is one press of the button: sent again after a lost answer,
 * it gives the same payment back instead of a second one.
 */
export const changePlan = (plan: PlanChoice, requestId: string, expectedTodayCents: number) =>
  send<BillingAnswer>("/change", "POST", { plan, requestId, expectedTodayCents });

export const keepPlan = () => send<BillingAnswer>("/pending-change", "DELETE");
export const pausePlan = (months: number) => send<BillingAnswer>("/pause", "POST", { months });
export const resumePlan = () => send<BillingAnswer>("/resume", "POST");
export const checkPayment = () => send<BillingAnswer>("/check-payment", "POST");

export const cancelPlan = (reason: CancelReason | undefined, details: string) =>
  send<BillingAnswer>("/cancel", "POST", { reason: reason ?? null, details });

/** Starts adding an account: the parent approves it on PayPal's page at `approveUrl`. */
export const startMethod = (language: Locale) =>
  send<{ approveUrl: string }>("/methods", "POST", { language });
/** Starts saving a card: PayPal's own fields fill the setup this token names. */
export const startCard = (testCard?: TestCard) =>
  send<{ setupToken: string }>("/methods", "POST", { language: "en", type: "card", testCard });
/** Starts saving a pretend wallet. */
export const startWallet = (type: Wallet) =>
  send<{ setupToken: string }>("/methods", "POST", { language: "en", type });
export const finishMethod = () => send<BillingAnswer>("/methods/finish", "POST");
export const makeDefault = (id: string) => send<BillingAnswer>(`/methods/${id}/default`, "PUT");
export const removeMethod = (id: string) => send<BillingAnswer>(`/methods/${id}`, "DELETE");
export const saveDetails = (details: BillingDetails) =>
  send<BillingAnswer>("/details", "PUT", details);
