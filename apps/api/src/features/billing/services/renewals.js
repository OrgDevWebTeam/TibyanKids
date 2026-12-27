// What happens to a plan when its time comes: it renews, ends, pauses, or starts again after a pause.
// The billing job calls this, and a parent who changes the payment method of an unpaid plan.
import { FREE, planLine } from "./accountTypes.js";
import { giveBackKept } from "./coupons.js";
import { addDaysTo } from "./periods.js";
import { methodOf, pay } from "./payments.js";
import { renewalOf } from "./quote.js";
import { noteAudit } from "../../../shared/security/audit.js";
import { tellFailed, tellPlan } from "./billingNotices.js";

// A payment that failed is tried again twice, three days apart. The plan stays open until then.
const RETRY_DAYS = 3;
const MAX_ATTEMPTS = 3;

/** What a plan becomes when it ends. */
export const endedAt = (now) => ({
  status: "ended",
  endedAt: now,
  pendingPlan: null,
  coupon: null,
  nextAttemptAt: null,
  pausedFrom: null,
  resumesAt: null,
});

/** Ends the plan and moves the family to the free one. */
export async function endPlan(account, now, { tell = true } = {}) {
  const { plan } = account.subscription;
  // Its time is over, so what it was is said without its state
  const oldValue = planLine(plan);
  await giveBackKept(account.subscription, account.familyId);
  account.subscription.set(endedAt(now));
  await account.save();
  await noteAudit({
    action: "billing.plan_ended",
    target: { type: "Family", id: account.familyId },
    meta: { oldValue, newValue: FREE },
  });
  if (tell) {
    await tellPlan(account, "subscription_ended", { key: now.toISOString(), plan, date: now });
  }
}

/** A payment did not go through, or there is nothing to pay with. */
async function onFailed(account, payment, dueAt, now) {
  const { subscription } = account;
  subscription.failedAttempts += 1;
  if (subscription.status !== "past_due") {
    subscription.status = "past_due";
    subscription.periodEnd = dueAt;
    subscription.pausedFrom = null;
    subscription.resumesAt = null;
  }
  if (subscription.failedAttempts >= MAX_ATTEMPTS) return endPlan(account, now);
  subscription.nextAttemptAt = addDaysTo(now, RETRY_DAYS);
  await account.save();
  await tellFailed(account, payment);
}

/** Pays for the next period. @returns the payment, or null without one. */
export async function renew(client, account, now) {
  const { subscription } = account;
  const dueAt = subscription.status === "paused" ? subscription.resumesAt : subscription.periodEnd;
  let quote = renewalOf(subscription, dueAt);
  // The server was away for a whole period: the family does not pay for time it did not have
  if (quote.nextPaymentAt <= now)
    quote = renewalOf({ ...subscription.toObject(), anchorDay: now.getUTCDate() }, now);

  // A coupon for all of it needs no way to pay
  if (quote.todayCents > 0 && !methodOf(account)) {
    await onFailed(account, null, dueAt, now);
    return null;
  }
  const payment = await pay(client, account, {
    quote,
    requestKey: `renewal/${dueAt.toISOString()}/${subscription.failedAttempts}`,
    now,
  });
  if (payment.status === "failed") await onFailed(account, payment, dueAt, now);
  // Paid: applyPayment gave the new period. Pending: the next run looks again.
  return payment;
}

/** Moves one plan on, if its time has come. `account` is locked by the caller. */
export async function moveOn(client, account, now) {
  const { subscription } = account;
  if (!subscription) return;
  const { status, periodEnd, resumesAt, nextAttemptAt } = subscription;

  if (status === "past_due") {
    if (nextAttemptAt <= now) await renew(client, account, now);
  } else if (status === "paused") {
    if (resumesAt <= now) await renew(client, account, now);
  } else if ((status === "active" || status === "trialing") && periodEnd <= now) {
    // Cancelled, or given by an admin: nobody agreed to a payment
    if (subscription.cancelledAt || subscription.granted) return endPlan(account, now);
    if (resumesAt && resumesAt > now) {
      subscription.status = "paused";
      subscription.pausedFrom = periodEnd;
      await account.save();
      return;
    }
    await renew(client, account, now);
  }
}
