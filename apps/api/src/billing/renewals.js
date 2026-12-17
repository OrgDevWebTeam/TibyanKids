// What happens to a plan when its time comes: it renews, ends, pauses, or starts again after a pause.
// The billing job calls this, and a parent who changes the payment method of an unpaid plan.
import { addDaysTo } from "./periods.js";
import { methodOf, pay } from "./payments.js";
import { renewalOf } from "./quote.js";
import { tellFailed, tellInApp } from "./billingNotices.js";

// A payment that failed is tried again twice, three days apart. The plan stays open until then.
export const RETRY_DAYS = 3;
const MAX_ATTEMPTS = 3;

export async function endPlan(account, now, { tell = true } = {}) {
  const { subscription } = account;
  subscription.status = "ended";
  subscription.endedAt = now;
  subscription.pendingPlan = null;
  subscription.nextAttemptAt = null;
  subscription.pausedFrom = null;
  subscription.resumesAt = null;
  await account.save();
  if (tell) await tellInApp(account, "subscription_ended", now.toISOString());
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

/** Pays for the next period. @returns the payment, or null when there is nothing to pay with. */
export async function renew(client, account, now) {
  const { subscription } = account;
  const dueAt = subscription.status === "paused" ? subscription.resumesAt : subscription.periodEnd;
  let quote = renewalOf(subscription, dueAt);
  // The server was away for a whole period: the family does not pay for time it did not have
  if (quote.nextPaymentAt <= now)
    quote = renewalOf({ ...subscription.toObject(), anchorDay: now.getUTCDate() }, now);

  if (!methodOf(account)) {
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
    if (subscription.cancelledAt) return endPlan(account, now);
    if (resumesAt && resumesAt > now) {
      subscription.status = "paused";
      subscription.pausedFrom = periodEnd;
      await account.save();
      return;
    }
    await renew(client, account, now);
  }
}
