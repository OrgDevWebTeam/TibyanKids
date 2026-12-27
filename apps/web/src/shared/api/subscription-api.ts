import { type Locale } from "@/shared/i18n/config";
import { type ApiResult, apiRequest } from "./client";
import { getSession } from "@/shared/session/session-store";

// The family's plan and its payments (docs/contracts/subscription.md). Every price comes from the
// API: the page never has one of its own. PayPal keeps the account and the card; the app only gets
// the account's shortened email, or the card's brand and last digits.

export const PLANETS = ["quran", "arabic", "faith", "character", "story"] as const;
export type Planet = (typeof PLANETS)[number];
/** What a custom plan had before a family could pick everything in it. */
type Track = "quran" | "arabic" | "faith" | "stories";
/** The minutes on a planet are sold in steps of this. */
export const MINUTES_STEP = 5;
/** "custom", or the key of a plan. A platform admin can add plans, so the names come from the API. */
export type PlanKey = string;
export type PlanText = { en: string; ar: string };
export type PlanLineKind =
  | "children"
  | "sessions"
  | "sessions_per_child"
  | "one_to_one"
  | "group_sessions"
  | "minutes"
  | `minutes_${Planet}`
  | `unlimited_${"children" | "one_to_one" | "group_sessions" | "minutes" | `minutes_${Planet}`}`
  | "review"
  | "level_up";

/** One line of what a plan includes. `kind`: the app has its own words for it. */
export type PlanItem = {
  label: PlanText;
  count: number | null;
  kind: PlanLineKind | null;
};
export type Cycle = "monthly" | "six_months" | "yearly";

/** What a family picks in a custom plan, for each child. */
export type Picked = {
  /** The minutes a day on each planet that is in it. */
  planets: Partial<Record<Planet, number>>;
  /** A month. */
  oneToOne: number;
  groupSessions: number;
  teacherReview: boolean;
  levelUp: boolean;
};

/** What the family chooses. All but the first two are the custom plan's. */
export type PlanChoice = { key: PlanKey; cycle: Cycle; children?: number } & Partial<Picked>;

/** What a plan gives. Amounts are in cents. */
export type PlanOffer = {
  key: PlanKey;
  name?: PlanText;
  /** null: a custom plan, or an old one. The numbers below say what it gives. */
  items?: PlanItem[] | null;
  monthlyCents: number;
  children: number;
  /** The custom plan's only. */
  tracks: number;
  /** 0: none, or no limit when `unlimitedSessions`. */
  sessions: number;
  unlimitedSessions?: boolean;
  /** Whether `sessions` is for each child, or for the whole family. */
  perChild: boolean;
  teacherReview: boolean;
};

export type Plan = PlanOffer & {
  cycle: Cycle;
  priceCents: number;
  trackList: Track[];
  picked?: Picked | null;
};

/** What each thing in a custom plan costs, for one child and one month, and the most of it. */
export type CustomRates = {
  childCents: number;
  /** A planet, and every 5 minutes a day on it. */
  planets: Record<Planet, { planetCents: number; minutesCents: number }>;
  oneToOneCents: number;
  groupCents: number;
  reviewCents: number;
  levelUpCents: number;
  maxChildren: number;
  maxOneToOne: number;
  maxGroup: number;
  maxMinutes: number;
};

export type Catalog = {
  /** What a family without a plan has. null: a platform admin does not show it. */
  free?: { name: PlanText; tagline: PlanText; items: PlanItem[] } | null;
  plans: (PlanOffer & {
    yearlyCents: number;
    tagline?: PlanText;
    /** Percent off, already taken off the prices. The full ones are without it. */
    discount?: number;
    fullMonthlyCents?: number;
    fullYearlyCents?: number;
  })[];
  custom: CustomRates & { name?: PlanText; hidden?: boolean };
  cycles: { key: Cycle; months: number; discount: number; customOnly: boolean }[];
};

export type Subscription = {
  /** granted: Tibyan gave it. It is free until `periodEnd`, then it ends. */
  status: "trialing" | "active" | "past_due" | "cancelled" | "paused" | "granted";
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
  /** Taken off the next payment already. */
  coupon?: { code: string; percent: number } | null;
};

export type PaymentMethod = {
  id: string;
  provider: "paypal" | "card";
  /** "sa•••@example.com" or "Visa •••• 1234" */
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
  trialDays: number;
  subscription: Subscription | null;
  /** A coupon can be typed for the next payment. */
  takesCoupon?: boolean;
  /** PayPal has not said yet how a payment ended. */
  paymentPending: boolean;
  methods: PaymentMethod[];
  details: BillingDetails | null;
};

export type Coupon = { code: string; percent: number; offCents: number };

export type Payment = {
  id: string;
  kind: "start" | "upgrade" | "switch" | "due" | "resume" | "renewal";
  status: "pending" | "paid" | "failed" | "refunded";
  date: string;
  plan: Plan;
  amountCents: number;
  refundedCents: number;
  /** What a coupon took off. */
  coupon?: Coupon | null;
  receiptNumber: string | null;
  paidWith: string | null;
  billedTo: string | null;
  /** The company that sold it. */
  seller?: Record<
    "name" | "registrationNumber" | "taxNumber" | "address" | "email",
    string | null
  > | null;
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
  /** Off today's payment, or the one after a free trial. */
  coupon?: Coupon | null;
  /** The plan has a coupon that this family could use. */
  takesCoupon?: boolean;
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

/** Sends a request about the family's subscription. */
async function send<T>(
  path = "",
  method: Method = "GET",
  body?: Record<string, unknown>,
): Promise<ApiResult<T>> {
  const session = getSession();
  if (session.status !== "signed-in") return { ok: false, error: { kind: "unauthorized" } };
  return apiRequest<T>(`${ROOT}${path}`, { method, token: session.token, body });
}

/** Reads the plan and the cards. */
export const getBilling = () => send<Billing>();
/** Reads the plans on sale. */
export const getCatalog = () => send<Catalog>("/plans");
/** The same plans for a visitor, on the landing page: without the custom plan's rates. */
export const getPublicPlans = () =>
  apiRequest<Pick<Catalog, "free" | "plans" | "cycles">>("/api/v1/plans", {});

/** Reads the family's payments. */
export async function getPayments(): Promise<ApiResult<Payment[]>> {
  const result = await send<{ payments: Payment[] }>("/payments");
  return result.ok ? { ok: true, data: result.data.payments } : result;
}

/** Asks what a plan would cost today. */
export async function getQuote(plan: PlanChoice, coupon?: string): Promise<ApiResult<Quote>> {
  const result = await send<{ quote: Quote }>("/quote", "POST", { plan, coupon });
  return result.ok ? { ok: true, data: result.data.quote } : result;
}

// requestId is one press of the button: sent again, it never makes a second payment
/** Buys or changes the plan. */
export const changePlan = (
  plan: PlanChoice,
  requestId: string,
  expectedTodayCents: number,
  coupon?: string,
) => send<BillingAnswer>("/change", "POST", { plan, coupon, requestId, expectedTodayCents });

/** Uses a coupon. */
export const addCoupon = (coupon: string) => send<BillingAnswer>("/coupon", "POST", { coupon });
/** Takes the coupon away. */
export const removeCoupon = () => send<BillingAnswer>("/coupon", "DELETE");
/** Stays on the plan that was about to change. */
export const keepPlan = () => send<BillingAnswer>("/pending-change", "DELETE");
/** Pauses the plan. */
export const pausePlan = (months: number) => send<BillingAnswer>("/pause", "POST", { months });
/** Ends the pause. */
export const resumePlan = () => send<BillingAnswer>("/resume", "POST");
/** Asks whether the payment arrived. */
export const checkPayment = () => send<BillingAnswer>("/check-payment", "POST");

/** Cancels the plan, with the reason. */
export const cancelPlan = (reason: CancelReason | undefined, details: string) =>
  send<BillingAnswer>("/cancel", "POST", { reason: reason ?? null, details });

/** Starts adding an account: the parent approves it on PayPal's page at `approveUrl`. */
export const startMethod = (language: Locale) =>
  send<{ approveUrl: string }>("/methods", "POST", { language });
/** Starts saving a card: PayPal's own fields fill the setup this token names. */
export const startCard = (testCard?: TestCard) =>
  send<{ setupToken: string }>("/methods", "POST", { language: "en", type: "card", testCard });
/** Saves the card that PayPal confirmed. */
export const finishMethod = () => send<BillingAnswer>("/methods/finish", "POST");
/** Uses this card first. */
export const makeDefault = (id: string) => send<BillingAnswer>(`/methods/${id}/default`, "PUT");
/** Removes a card. */
export const removeMethod = (id: string) => send<BillingAnswer>(`/methods/${id}`, "DELETE");
/** Saves the details on the receipts. */
export const saveDetails = (details: BillingDetails) =>
  send<BillingAnswer>("/details", "PUT", details);
