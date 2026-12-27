// What a family pays when it starts, changes or takes back its plan, before it says yes. Pure: the
// page shows this, and the payment uses the same function, so the two can never differ.
//
// Like the big memberships (Amazon Prime and others): going up starts today and only the difference
// for the days left is paid; going down starts when the paid time ends, and nothing is paid today.
import AppError from "../../../shared/AppError.js";
import { planToday, samePlan } from "./plans.js";
import { CYCLES, FREE_KEY } from "./planLines.js";
import { addDaysTo, addMonths, daysBetween } from "./periods.js";

const months = (plan) => CYCLES[plan.cycle].months;

/** The cents a coupon takes off. 100% leaves nothing to pay, and then there is no payment. */
export const offOf = (cents, coupon) => (coupon ? Math.round((cents * coupon.percent) / 100) : 0);

/** A whole new period that starts at `from`. */
const period = (plan, from, anchorDay = from.getUTCDate()) => ({
  periodStart: from,
  periodEnd: addMonths(from, months(plan), anchorDay),
  anchorDay,
});

/** How long before a higher price is paid the parent is told about it, at least. */
export const PRICE_NOTICE_DAYS = 7;

/**
 * True while the family has a plan: "ended" is kept only as the last known state. A plan an admin gave
 * is over on its last day, also before the billing job has been there.
 */
export const isLive = (subscription, now = new Date()) =>
  Boolean(subscription) &&
  subscription.status !== "ended" &&
  !(subscription.granted && subscription.periodEnd <= now);

/** The plan a family has now, for a coupon that is only for some of them. */
export const holderOf = (subscription, now) =>
  isLive(subscription, now) ? subscription.plan.key : FREE_KEY;

/** When the next payment of a plan is due. */
export const dueDateOf = (subscription) => subscription.resumesAt ?? subscription.periodEnd;

/** The plan of the next payment as it was agreed, and as it is sold today. */
export function pricesOf(subscription) {
  const agreed = subscription.pendingPlan ?? subscription.plan;
  return { agreed, today: planToday(agreed) };
}

/**
 * The plan that is paid at `dueAt`: as it is sold today. A higher price than the family agreed to
 * counts only when it was told in time (billingJob.js); until then the old one stays.
 */
export function nextPlanOf(subscription, dueAt) {
  const { agreed, today } = pricesOf(subscription);
  if (today.priceCents <= agreed.priceCents) return today;
  const told = subscription.priceNotice;
  const inTime =
    told &&
    told.priceCents >= today.priceCents &&
    addDaysTo(told.toldAt, PRICE_NOTICE_DAYS) <= dueAt;
  return inTime ? today : agreed;
}

/**
 * The next payment of a plan that is open: when, and how much after the coupon that is kept for it.
 * null when none is taken: a cancelled plan, or one an admin gave.
 */
export function nextPaymentOf(subscription) {
  const { status, cancelledAt, granted, resumesAt, periodEnd, nextAttemptAt, coupon } =
    subscription;
  if (cancelledAt || granted) return null;
  const { priceCents } = nextPlanOf(subscription, dueDateOf(subscription));
  return {
    // past_due is paid when it is tried again; a pause when it ends
    at: status === "past_due" ? nextAttemptAt : (resumesAt ?? periodEnd),
    cents: priceCents - offOf(priceCents, coupon),
  };
}

/** A trial: nothing to pay today, the plan's price when it ends. */
function trial(plan, now, period) {
  return {
    kind: "trial",
    todayCents: 0,
    startsAt: now,
    nextPaymentAt: period.periodEnd,
    nextPaymentCents: plan.priceCents,
    change: { status: "trialing", plan, ...period },
  };
}

/**
 * What a family pays today and next for `plan`.
 * @param {object|null} current  the family's subscription
 * @param {object} plan          from planFrom()
 * @param {{ now: Date, trialDays: number }} options  trialDays is 0 for a family that had its trial
 * @returns {{ kind: string, todayCents: number, change: object|null, ... }}
 *   kind: start | trial | upgrade | switch | scheduled | due | resume
 *   change: what the subscription becomes once paid; null for "scheduled"
 */
export function quoteFor(current, plan, { now, trialDays }) {
  if (!isLive(current, now)) {
    if (trialDays > 0) {
      const periodEnd = addDaysTo(now, trialDays);
      return trial(plan, now, { periodStart: now, periodEnd, anchorDay: periodEnd.getUTCDate() });
    }
    return full("start", plan, now);
  }

  // An admin gave this plan, so the first payment starts one, like any other first payment
  if (current.granted) return full("start", plan, now);

  // The time is not paid yet, so any plan is paid in full, from the day it was due
  if (current.status === "past_due") {
    const quote = full("due", plan, current.periodEnd, current.anchorDay);
    return plan.key === current.plan.key ? withKept(quote, current.coupon) : quote;
  }
  if (current.status === "paused") {
    const quote = full("resume", plan, now);
    return plan.key === current.plan.key ? withKept(quote, current.coupon) : quote;
  }

  if (current.cancelledAt || current.resumesAt)
    throw new AppError(409, "Resume the subscription first");
  if (samePlan(current.plan, plan)) throw new AppError(409, "This is already your plan");

  if (current.status === "trialing") {
    const { periodStart, periodEnd, anchorDay } = current;
    return trial(plan, now, { periodStart, periodEnd, anchorDay });
  }
  return changePaidPlan(current, plan, now);
}

/** Changes a plan whose time is paid: now for more, at the end of the paid time for less. */
function changePaidPlan(current, plan, now) {
  const before = current.plan;
  const unusedDays = daysBetween(now, current.periodEnd);
  const totalDays = Math.max(1, daysBetween(current.periodStart, current.periodEnd));
  const share = (cents) => Math.round((cents * Math.min(unusedDays, totalDays)) / totalDays);

  const smaller = plan.monthlyCents < before.monthlyCents;
  const sameCycle = plan.cycle === before.cycle;
  // After an admin's change the plan can be worth more than what was paid
  const known = Number.isInteger(current.paidCents);
  const creditCents = share(known ? current.paidCents : before.priceCents);

  // The same cycle and a higher price: the days left, at the difference
  if (!smaller && sameCycle && plan.priceCents > before.priceCents) {
    const { periodStart, periodEnd, anchorDay } = current;
    const todayCents = share(plan.priceCents - before.priceCents);
    return {
      kind: "upgrade",
      todayCents,
      // What is paid for the open time in all
      paidCents: (known ? current.paidCents : before.priceCents) + todayCents,
      unusedDays,
      startsAt: now,
      nextPaymentAt: periodEnd,
      nextPaymentCents: plan.priceCents,
      change: {
        status: "active",
        plan,
        periodStart,
        periodEnd,
        anchorDay,
        ...(known ? { paidCents: current.paidCents + todayCents } : {}),
      },
    };
  }

  // A longer cycle: a new period starts today, less what is left of the old one
  if (!smaller && months(plan) > months(before) && plan.priceCents > creditCents) {
    const quote = full("switch", plan, now);
    return { ...quote, todayCents: plan.priceCents - creditCents, creditCents, unusedDays };
  }

  // Less, or a shorter cycle: when the paid time ends
  return {
    kind: "scheduled",
    todayCents: 0,
    startsAt: current.periodEnd,
    nextPaymentAt: current.periodEnd,
    nextPaymentCents: plan.priceCents,
    plan,
    change: null,
  };
}

function full(kind, plan, from, anchorDay) {
  const change = { status: "active", plan, ...period(plan, from, anchorDay) };
  return {
    kind,
    todayCents: plan.priceCents,
    startsAt: from,
    nextPaymentAt: change.periodEnd,
    nextPaymentCents: plan.priceCents,
    change,
  };
}

/** A payment with the coupon the family kept for it: after a trial, or typed for the next payment. */
function withKept(quote, coupon) {
  if (!coupon) return quote;
  const offCents = offOf(quote.todayCents, coupon);
  const todayCents = quote.todayCents - offCents;
  return {
    ...quote,
    todayCents,
    coupon: { code: coupon.code, percent: coupon.percent, offCents },
    // What was really paid, so a later change never gives back more than that
    change: { ...quote.change, paidCents: todayCents },
  };
}

/** The payment of the next period, when the paid time (or the pause) ends. */
export function renewalOf(subscription, from) {
  const plan = nextPlanOf(subscription, from);
  return withKept(full("renewal", plan, from, subscription.anchorDay), subscription.coupon);
}
