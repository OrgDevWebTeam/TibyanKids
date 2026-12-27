// Who is on which plan, for the platform's own pages (docs/contracts/admin-subscriptions.md).
// Subscriptions uses it and Revenue will, so the two can never count differently.
//
// An account is one parent. A plan belongs to the family, and a family has one parent, so nobody is
// counted twice. Children are not accounts here: nothing about them is read.
import mongoose from "mongoose";
import BillingAccount from "../models/BillingAccount.js";
import Family from "../../accounts/models/Family.js";
import User from "../../accounts/models/User.js";
import { plainName, planValues } from "./plans.js";
import { CUSTOM_KEY, FREE_KEY } from "./planLines.js";

export const FREE = FREE_KEY;
/** Free and the plans there are now. A deleted plan is only listed while somebody has it. */
export const accountTypes = () => [FREE, ...planValues().plans.map((plan) => plan.key), CUSTOM_KEY];
export const PARENT_ACCOUNTS = Object.freeze({ role: "parent" });

/**
 * The plan a subscription gives at `now`, and its state. The same rules as the parent's own page and
 * the billing job:
 * - trialing, active and past_due have their plan. past_due keeps it while the payment is retried.
 * - Cancelled keeps it until the end of the paid time.
 * - Granted: a platform admin gave it, unpaid, until its last day.
 * - Paused has no payments and no lessons, so it is free until it starts again.
 * - Ended, or never bought, is free.
 * The job runs every few minutes, so a time that is over counts before the job has been there.
 */
export function accountType(subscription, now) {
  const none = { type: FREE, state: null };
  if (!subscription || subscription.status === "ended") return none;
  const { status, cancelledAt, resumesAt, periodEnd, plan, granted } = subscription;
  const over = periodEnd <= now;
  if (status === "paused" || (resumesAt && over)) return { type: FREE, state: "paused" };
  if (cancelledAt) return over ? none : { type: plan.key, state: "cancelled" };
  if (granted) return over ? none : { type: plan.key, state: "granted" };
  return { type: plan.key, state: status };
}

/** A plan for the audit log: "family, monthly". The web says it in words (admin/audit-change.ts). */
export const planLine = ({ key, cycle }) => `${plainName(key)}, ${cycle}`;

/** What a family has now, for the audit log: "family, monthly, active", or "free". */
export function planText(subscription, now = new Date()) {
  const { type, state } = accountType(subscription, now);
  return type === FREE
    ? FREE
    : `${planLine({ key: type, cycle: subscription.plan.cycle })}, ${state}`;
}

/** The day of a date, for the audit log. */
export const auditDay = (date) => date.toISOString().slice(0, 10);

/** One parent's plan now: { type, state }. */
export async function planOfParent(parentId, now = new Date()) {
  const family = await Family.findOne({ parentId }).select("_id").lean();
  const billing =
    family &&
    (await BillingAccount.findOne({ familyId: family._id })
      .select(
        "subscription.status subscription.cancelledAt subscription.resumesAt " +
          "subscription.periodEnd subscription.plan subscription.granted",
      )
      .lean());
  return accountType(billing?.subscription, now);
}

/** Runs `work(session)` on the database as it was at one moment, so its numbers always agree. */
export async function atOneMoment(work) {
  const session = await mongoose.startSession({ snapshot: true });
  try {
    return await work(session);
  } finally {
    await session.endSession();
  }
}

/**
 * The parents who ever had a plan that has not ended, as a Map by their id, and the platform's
 * totals: { accounts, onPlan, types: { free, starter, ... } }. Everyone else is free.
 */
export async function readAccounts(session, now = new Date()) {
  const billing = await BillingAccount.find({
    "subscription.status": { $in: ["trialing", "active", "past_due", "paused"] },
  })
    .select(
      "familyId methods._id methods.provider methods.label methods.brand defaultMethodId " +
        "details.name subscription.status subscription.cancelledAt " +
        "subscription.resumesAt subscription.periodEnd subscription.plan subscription.granted " +
        "subscription.paidCents subscription.coupon subscription.pendingPlan " +
        "subscription.priceNotice subscription.nextAttemptAt",
    )
    .session(session)
    .lean();
  const families = await Family.find({ _id: { $in: billing.map((item) => item.familyId) } })
    .select("parentId")
    .session(session)
    .lean();
  const parents = new Map(families.map((family) => [String(family._id), String(family.parentId)]));
  const known = new Set(
    (
      await User.find({ ...PARENT_ACCOUNTS, _id: { $in: [...parents.values()] } })
        .select("_id")
        .session(session)
        .lean()
    ).map((user) => String(user._id)),
  );
  const accounts = await User.countDocuments(PARENT_ACCOUNTS).session(session);

  const plans = new Map();
  const types = Object.fromEntries(accountTypes().map((type) => [type, 0]));
  // Not "paid": a trial and an overdue plan are here too
  let onPlan = 0;
  for (const { familyId, subscription, methods = [], defaultMethodId, details } of billing) {
    const parentId = parents.get(String(familyId));
    if (!known.has(parentId)) continue;
    const { type, state } = accountType(subscription, now);
    plans.set(parentId, {
      type,
      state,
      plan: subscription.plan,
      subscription,
      billedTo: details?.name || null,
      familyId,
      trial: subscription.status === "trialing",
      paidCents: subscription.paidCents,
      // Kept for the next payment
      coupon: subscription.coupon ?? null,
      // What the next payment is taken from
      method: methods.find((each) => defaultMethodId && each._id.equals(defaultMethodId)) ?? null,
    });
    if (type === FREE) continue;
    types[type] = (types[type] ?? 0) + 1;
    onPlan += 1;
  }
  types[FREE] = accounts - onPlan;
  return { plans, totals: { accounts, onPlan, types } };
}
