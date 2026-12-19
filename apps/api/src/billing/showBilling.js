// What the parent's app gets about its plan. PayPal's keys and ids never leave the server.
import { methodOf } from "./payments.js";
import { isLive } from "./quote.js";
import { addMonths } from "./periods.js";

export const showPlan = (plan) =>
  plan && {
    key: plan.key,
    cycle: plan.cycle,
    monthlyCents: plan.monthlyCents,
    priceCents: plan.priceCents,
    children: plan.children,
    tracks: plan.tracks,
    trackList: [...plan.trackList],
    sessions: plan.sessions,
    perChild: plan.perChild,
    teacherReview: plan.teacherReview,
  };

export const showMethod = (account, method) => ({
  id: String(method._id),
  provider: method.provider,
  label: method.label,
  brand: method.brand ?? null,
  expiry: method.expiry ?? null,
  isDefault: method._id.equals(account.defaultMethodId),
});

function showSubscription(subscription) {
  if (!isLive(subscription)) return null;
  const { status, cancelledAt, resumesAt } = subscription;
  const next = subscription.pendingPlan ?? subscription.plan;
  // past_due is paid when it is tried again; a pause when it ends
  const nextPaymentAt = cancelledAt
    ? null
    : status === "past_due"
      ? subscription.nextAttemptAt
      : (resumesAt ?? subscription.periodEnd);
  return {
    status: cancelledAt ? "cancelled" : status,
    plan: showPlan(subscription.plan),
    pendingPlan: showPlan(subscription.pendingPlan),
    periodStart: subscription.periodStart,
    periodEnd: subscription.periodEnd,
    trial: status === "trialing",
    pausesAt: resumesAt && status !== "paused" ? subscription.periodEnd : null,
    pausedFrom: subscription.pausedFrom,
    resumesAt,
    nextPaymentAt,
    nextPaymentCents: cancelledAt ? null : next.priceCents,
    nextAttemptAt: subscription.nextAttemptAt,
  };
}

export function showAccount(account, { pending, payments, cards, wallets, trialDays }) {
  return {
    // off: nothing can be bought yet. test: no real money moves
    payments,
    // null: no cards. PayPal's fields need the client id, which is public; none in the mock
    cards,
    // The mock's pretend Google Pay and Apple Pay: empty with the real PayPal
    wallets,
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

export const showPayment = (payment) => ({
  id: String(payment._id),
  kind: payment.kind,
  status: payment.status,
  date: payment.paidAt ?? payment.createdAt,
  plan: showPlan(payment.plan),
  amountCents: payment.amountCents,
  refundedCents: payment.refundedCents,
  receiptNumber: payment.receiptNumber ?? null,
  paidWith: payment.paidWith,
  billedTo: payment.billedTo?.name ?? null,
});

export const showQuote = (quote) => ({
  kind: quote.kind,
  plan: showPlan(quote.change?.plan ?? quote.plan),
  todayCents: quote.todayCents,
  creditCents: quote.creditCents ?? 0,
  unusedDays: quote.unusedDays ?? 0,
  startsAt: quote.startsAt,
  nextPaymentAt: quote.nextPaymentAt,
  nextPaymentCents: quote.nextPaymentCents,
});

/** When a pause of `months` would end. */
export const pauseEnd = (subscription, months) =>
  addMonths(subscription.periodEnd, months, subscription.anchorDay);
