// What a platform admin's change of a parent's plan makes of the subscription. Pure: the preview and
// the change use the same function, so what the admin reads is what happens.
//
// Nothing is ever charged here. A parent who pays goes on paying, at the new plan's price, from the
// end of the time that is open now. Anyone else never agreed to a payment, so the plan is `granted`:
// it is open until its last day and then ends.
import AppError from "../../../shared/AppError.js";
import { addDaysTo, addMonths } from "./periods.js";
import { PRICE_NOTICE_DAYS, isLive, nextPlanOf } from "./quote.js";

/** True while the time that is open now can go on under another plan. */
export const hasOpenTime = (subscription, now) =>
  isLive(subscription, now) &&
  ["active", "trialing"].includes(subscription.status) &&
  subscription.periodEnd > now;

/**
 * @param {object|null} current  the family's subscription, as a plain object
 * @param {object} plan          from planFrom()
 * @param {{ months: number, now: Date, hasMethod: boolean }} options  months: free time to add
 */
export function changedByAdmin(current, plan, { months, now, hasMethod }) {
  const open = hasOpenTime(current, now);
  if (!open && !months) throw new AppError(409, "Choose for how long", "time_needed");

  // A cancelled plan stays cancelled, unless the admin gives more time
  const cancelled = open && current.cancelledAt && !months;
  const renews = Boolean(open && hasMethod && !current.granted && !current.cancelledAt);

  const from = open ? current.periodEnd : now;
  let periodEnd = months ? addMonths(from, months) : from;
  // Nobody pays more than before without some days to read about it and to cancel
  if (renews && plan.priceCents > nextPlanOf(current, current.periodEnd).priceCents) {
    const earliest = addDaysTo(now, PRICE_NOTICE_DAYS);
    if (periodEnd < earliest) periodEnd = earliest;
  }
  const moved = periodEnd - from;

  return {
    status: open && current.status === "trialing" && (renews || cancelled) ? "trialing" : "active",
    plan,
    periodStart: open ? current.periodStart : now,
    periodEnd,
    anchorDay: open && moved === 0 ? current.anchorDay : periodEnd.getUTCDate(),
    granted: !renews && !cancelled,
    // What was really paid for this time, so a later change never gives back more than that
    paidCents: open ? paidFor(current) : 0,
    cancelledAt: cancelled ? current.cancelledAt : null,
    cancelReason: cancelled ? current.cancelReason : null,
    cancelDetails: cancelled ? current.cancelDetails : "",
    // A pause that was planned moves with the end of the open time
    resumesAt: renews && current.resumesAt ? new Date(current.resumesAt.getTime() + moved) : null,
  };
}

function paidFor({ status, granted, paidCents, plan }) {
  if (Number.isInteger(paidCents)) return paidCents;
  return granted || status === "trialing" ? 0 : plan.priceCents;
}

/** What an admin reads before saying yes: until when, and what is paid then. */
export const outcomeOf = (subscription) => {
  const pays = !subscription.granted && !subscription.cancelledAt;
  return {
    periodEnd: subscription.periodEnd,
    nextPaymentAt: pays ? (subscription.resumesAt ?? subscription.periodEnd) : null,
    nextPaymentCents: pays ? subscription.plan.priceCents : null,
  };
};
