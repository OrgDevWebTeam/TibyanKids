// Who is on which plan, for the platform's own pages (docs/contracts/admin-subscriptions.md).
// Subscriptions uses it and Revenue will, so the two can never count differently.
//
// An account is one parent. A plan belongs to the family, and a family has one parent, so nobody is
// counted twice. Children are not accounts here: nothing about them is read.
import mongoose from "mongoose";
import BillingAccount from "../Models/BillingAccount.js";
import Family from "../Models/Family.js";
import User from "../Models/User.js";
import { PLAN_KEYS } from "./plans.js";

export const FREE = "free";
export const ACCOUNT_TYPES = Object.freeze([FREE, ...PLAN_KEYS]);
export const PARENT_ACCOUNTS = Object.freeze({ role: "parent" });

/**
 * The plan a subscription gives at `now`, and its state. The same rules as the parent's own page and
 * the billing job:
 * - trialing, active and past_due have their plan. past_due keeps it while the payment is retried.
 * - Cancelled keeps it until the end of the paid time.
 * - Paused has no payments and no lessons, so it is free until it starts again.
 * - Ended, or never bought, is free.
 * The job runs every few minutes, so a time that is over counts before the job has been there.
 */
export function accountType(subscription, now) {
  const none = { type: FREE, state: null };
  if (!subscription || subscription.status === "ended") return none;
  const { status, cancelledAt, resumesAt, periodEnd, plan } = subscription;
  const over = periodEnd <= now;
  if (status === "paused" || (resumesAt && over)) return { type: FREE, state: "paused" };
  if (cancelledAt) return over ? none : { type: plan.key, state: "cancelled" };
  return { type: plan.key, state: status };
}

/** One parent's plan now: { type, state }. */
export async function planOfParent(parentId, now = new Date()) {
  const family = await Family.findOne({ parentId }).select("_id").lean();
  const billing =
    family &&
    (await BillingAccount.findOne({ familyId: family._id })
      .select(
        "subscription.status subscription.cancelledAt subscription.resumesAt " +
          "subscription.periodEnd subscription.plan",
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
        "subscription.resumesAt subscription.periodEnd subscription.plan",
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
  const types = Object.fromEntries(ACCOUNT_TYPES.map((type) => [type, 0]));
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
      billedTo: details?.name || null,
      familyId,
      // What the next payment is taken from
      method: methods.find((each) => defaultMethodId && each._id.equals(defaultMethodId)) ?? null,
    });
    if (type === FREE) continue;
    types[type] += 1;
    onPlan += 1;
  }
  types[FREE] = accounts - onPlan;
  return { plans, totals: { accounts, onPlan, types } };
}
