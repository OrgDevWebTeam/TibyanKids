// What a family pays when it starts, changes or takes back its plan, before it says yes. Pure: the
// page shows this, and the payment uses the same function, so the two can never differ.
//
// Like the big memberships (Amazon Prime and others): going up starts today and only the difference
// for the days left is paid; going down starts when the paid time ends, and nothing is paid today.
import AppError from "../utils/AppError.js";
import { CYCLES, samePlan } from "./plans.js";
import { addDaysTo, addMonths, daysBetween } from "./periods.js";

const months = (plan) => CYCLES[plan.cycle].months;

/** A whole new period that starts at `from`. */
const period = (plan, from, anchorDay = from.getUTCDate()) => ({
  periodStart: from,
  periodEnd: addMonths(from, months(plan), anchorDay),
  anchorDay,
});

/** True while the family has a plan: "ended" is kept only as the last known state. */
export const isLive = (subscription) => Boolean(subscription) && subscription.status !== "ended";

/**
 * @param {object|null} current  the family's subscription
 * @param {object} plan          from planFrom()
 * @param {{ now: Date, trialDays: number }} options  trialDays is 0 for a family that had its trial
 * @returns {{ kind: string, todayCents: number, change: object|null, ... }}
 *   kind: start | trial | upgrade | switch | scheduled | due | resume
 *   change: what the subscription becomes once paid; null for "scheduled"
 */
export function quoteFor(current, plan, { now, trialDays }) {
  if (!isLive(current)) {
    if (trialDays > 0) {
      const periodEnd = addDaysTo(now, trialDays);
      return {
        kind: "trial",
        todayCents: 0,
        startsAt: now,
        nextPaymentAt: periodEnd,
        nextPaymentCents: plan.priceCents,
        change: {
          status: "trialing",
          plan,
          periodStart: now,
          periodEnd,
          anchorDay: periodEnd.getUTCDate(),
        },
      };
    }
    return full("start", plan, now);
  }

  // The time is not paid yet, so any plan is paid in full, from the day it was due
  if (current.status === "past_due") {
    return full("due", plan, current.periodEnd, current.anchorDay);
  }
  if (current.status === "paused") return full("resume", plan, now);

  if (current.cancelledAt || current.resumesAt)
    throw new AppError(409, "Resume the subscription first");
  if (samePlan(current.plan, plan)) throw new AppError(409, "This is already your plan");

  if (current.status === "trialing") {
    const { periodStart, periodEnd, anchorDay } = current;
    return {
      kind: "trial",
      todayCents: 0,
      startsAt: now,
      nextPaymentAt: periodEnd,
      nextPaymentCents: plan.priceCents,
      change: { status: "trialing", plan, periodStart, periodEnd, anchorDay },
    };
  }

  const before = current.plan;
  const unusedDays = daysBetween(now, current.periodEnd);
  const totalDays = Math.max(1, daysBetween(current.periodStart, current.periodEnd));
  const share = (cents) => Math.round((cents * Math.min(unusedDays, totalDays)) / totalDays);

  const smaller = plan.monthlyCents < before.monthlyCents;
  const sameCycle = plan.cycle === before.cycle;
  const creditCents = share(before.priceCents);

  // The same cycle and a higher price: the days left, at the difference
  if (!smaller && sameCycle && plan.priceCents > before.priceCents) {
    const { periodStart, periodEnd, anchorDay } = current;
    return {
      kind: "upgrade",
      todayCents: share(plan.priceCents - before.priceCents),
      unusedDays,
      startsAt: now,
      nextPaymentAt: periodEnd,
      nextPaymentCents: plan.priceCents,
      change: { status: "active", plan, periodStart, periodEnd, anchorDay },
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

/** The payment of the next period, when the paid time (or the pause) ends. */
export function renewalOf(subscription, from) {
  const plan = subscription.pendingPlan ?? subscription.plan;
  return full("renewal", plan, from, subscription.anchorDay);
}
