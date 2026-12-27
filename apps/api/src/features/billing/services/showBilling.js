// What the parent's app gets about its plan. PayPal's keys and ids never leave the server.
import { givesNow, nameOf } from "./plans.js";
import { CUSTOM_KEY, kindOf } from "./planLines.js";
import { methodOf, shownMethod } from "./payments.js";
import { isLive, nextPaymentOf } from "./quote.js";
import { addMonths } from "./periods.js";

/** Only the two languages of a text. */
const textOf = ({ en, ar }) => ({ en, ar });

/** `asBought`: with the name it had then, for a receipt. Otherwise with its name now. */
export const showPlan = (plan, { asBought = false } = {}) =>
  plan && {
    key: plan.key,
    name: textOf((asBought && plan.name) || nameOf(plan.key)),
    // null: a plan from before its lines were kept
    items:
      plan.name && (plan.key !== CUSTOM_KEY || plan.picked)
        ? [...plan.items]
            .filter(({ label }) => label.en !== "Learning tracks")
            .map(({ label, count }) => {
              const item = { label: textOf(label), count: count ?? null };
              return { ...item, kind: kindOf(item) };
            })
        : null,
    cycle: plan.cycle,
    monthlyCents: plan.monthlyCents,
    priceCents: plan.priceCents,
    children: plan.children,
    tracks: plan.tracks,
    trackList: [...plan.trackList],
    sessions: plan.sessions,
    perChild: plan.perChild,
    teacherReview: plan.teacherReview,
    // What the family picked, so it can be changed. null: not a custom plan, or an old one
    picked: plan.picked?.toObject?.() ?? plan.picked ?? null,
    // The limits are the plan's own, also for a family that bought it earlier (planLimits.js)
    ...(asBought ? null : givesNow(plan.key)),
  };

/** A payment method as the parent sees it. */
const showMethod = (account, method) => ({
  id: String(method._id),
  ...shownMethod(method),
  brand: method.brand ?? null,
  expiry: method.expiry ?? null,
  isDefault: method._id.equals(account.defaultMethodId),
});

/** The subscription as the parent sees it, or null. */
function showSubscription(subscription) {
  if (!isLive(subscription)) return null;
  const { status, cancelledAt, resumesAt } = subscription;
  const next = nextPaymentOf(subscription);
  return {
    status: cancelledAt ? "cancelled" : subscription.granted ? "granted" : status,
    plan: showPlan(subscription.plan),
    pendingPlan: showPlan(subscription.pendingPlan),
    periodStart: subscription.periodStart,
    periodEnd: subscription.periodEnd,
    trial: status === "trialing",
    pausesAt: resumesAt && status !== "paused" ? subscription.periodEnd : null,
    pausedFrom: subscription.pausedFrom,
    resumesAt,
    nextPaymentAt: next?.at ?? null,
    nextPaymentCents: next?.cents ?? null,
    nextAttemptAt: subscription.nextAttemptAt,
    // Taken off the next payment
    coupon: subscription.coupon
      ? { code: subscription.coupon.code, percent: subscription.coupon.percent }
      : null,
  };
}

/** The whole Subscription page's data. */
export function showAccount(account, { pending, payments, cards, trialDays, takesCoupon = false }) {
  return {
    // Whether a coupon can be typed for the next payment
    takesCoupon,
    // off: nothing can be bought yet. test: no real money moves
    payments,
    // null: no cards. PayPal's fields need the client id, which is public; none in the mock
    cards,
    trialDays: account?.trialUsedAt ? 0 : trialDays,
    subscription: showSubscription(account?.subscription),
    paymentPending: Boolean(pending),
    methods: (account?.methods ?? []).map((method) => showMethod(account, method)),
    hasDefaultMethod: Boolean(account && methodOf(account)),
    details: account?.details
      ? {
          name: account.details.name ?? "",
          email: account.details.email ?? "",
          street: account.details.street ?? "",
          city: account.details.city ?? "",
          country: account.details.country ?? "",
        }
      : null,
  };
}

/** A payment as the parent sees it. */
export const showPayment = (payment) => ({
  id: String(payment._id),
  kind: payment.kind,
  status: payment.status,
  date: payment.paidAt ?? payment.createdAt,
  plan: showPlan(payment.plan, { asBought: true }),
  amountCents: payment.amountCents,
  refundedCents: payment.refundedCents,
  coupon: payment.coupon
    ? {
        code: payment.coupon.code,
        percent: payment.coupon.percent,
        offCents: payment.coupon.offCents,
      }
    : null,
  receiptNumber: payment.receiptNumber ?? null,
  paidWith: payment.paidWith,
  billedTo: payment.billedTo?.name ?? null,
  seller: payment.seller ?? null,
});

/** A quote as the parent sees it. */
export const showQuote = (quote) => ({
  kind: quote.kind,
  plan: showPlan(quote.change?.plan ?? quote.plan),
  todayCents: quote.todayCents,
  creditCents: quote.creditCents ?? 0,
  unusedDays: quote.unusedDays ?? 0,
  startsAt: quote.startsAt,
  nextPaymentAt: quote.nextPaymentAt,
  nextPaymentCents: quote.nextPaymentCents,
  // Off today's payment, or the one after a free trial
  coupon: quote.coupon ?? null,
  takesCoupon: quote.takesCoupon ?? false,
});

/** When a pause of `months` would end. */
export const pauseEnd = (subscription, months) =>
  addMonths(subscription.periodEnd, months, subscription.anchorDay);
