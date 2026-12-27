// The Platform Admin's Subscriptions page: parents and their plans
// (docs/contracts/admin-subscriptions.md). An admin can change or cancel a parent's plan, and never
// takes a payment or gives one back. The list answers with what the table shows: no email of the account, no child, no billing address, no card number beyond
// the last 4 digits, and no key of PayPal.
import mongoose from "mongoose";
import BillingAccount from "../../billing/models/BillingAccount.js";
import Family from "../../accounts/models/Family.js";
import Payment from "../../billing/models/Payment.js";
import User from "../../accounts/models/User.js";
import { changedByAdmin, hasOpenTime, outcomeOf } from "../../billing/services/adminChange.js";
import { withAccount } from "../../billing/services/billingLock.js";
import { tellPlan } from "../../billing/services/billingNotices.js";
import { giveBackKept } from "../../billing/services/coupons.js";
import { assertNothingPending, methodOf, shownMethod } from "../../billing/services/payments.js";
import { payersOf } from "../../billing/services/payers.js";
import { CURRENCY, nameOf, planFrom } from "../../billing/services/plans.js";
import { isLive, nextPaymentOf } from "../../billing/services/quote.js";
import { endedAt } from "../../billing/services/renewals.js";
import { showPlan } from "../../billing/services/showBilling.js";
import {
  FREE,
  PARENT_ACCOUNTS,
  accountType,
  atOneMoment,
  readAccounts,
  auditDay,
  planText,
} from "../../billing/services/accountTypes.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { asActiveAdmin, searchFilter } from "./adminUserController.js";

// A receipt number is only given to a payment that went through
const RECEIPT = /^TK-\d{4}-\d{6,}$/i;
const PAID = { receiptNumber: { $exists: true } };

/** The latest receipt of each parent on the page. */
async function lastReceipts(userIds, session) {
  const families = await Family.find({ parentId: { $in: userIds } })
    .select("parentId")
    .session(session)
    .lean();
  const rows = await Payment.aggregate([
    { $match: { ...PAID, familyId: { $in: families.map((family) => family._id) } } },
    { $sort: { paidAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$familyId",
        number: { $first: "$receiptNumber" },
        paidAt: { $first: "$paidAt" },
        refunded: { $first: { $eq: ["$status", "refunded"] } },
        amount: { $first: "$amountCents" },
        currency: { $first: "$currency" },
        coupon: { $first: "$coupon" },
      },
    },
  ]).session(session);
  const byFamily = new Map(
    rows.map(({ _id, amount, coupon, ...receipt }) => [
      String(_id),
      // What was really charged, and the coupon that made it less
      { ...receipt, amount: amount ?? null, coupon: coupon ?? null },
    ]),
  );
  return new Map(
    families.map((family) => [String(family.parentId), byFamily.get(String(family._id))]),
  );
}

/** The parents a search finds: by name, email or id, or by the number of a receipt. */
async function searched(search, session) {
  if (!RECEIPT.test(search)) return searchFilter(search);
  const payment = await Payment.findOne({ receiptNumber: { $eq: search.toUpperCase() } })
    .select("familyId")
    .session(session)
    .lean();
  const family =
    payment?.familyId &&
    (await Family.findById(payment.familyId).select("parentId").session(session).lean());
  return { _id: family?.parentId ?? null };
}

function row({ _id, name }, account, { activated, startedAt, paying, receipt }) {
  const { type, state, plan, billedTo, method, coupon } = account ?? { type: FREE, state: null };
  // A plan an admin gave costs nothing and is paid with nothing
  const free = type === FREE || state === "granted";
  const next = free ? null : nextPaymentOf(account.subscription);
  return {
    id: _id,
    name: name ?? null,
    type,
    state,
    // The first payment of the plan that is open. A coupon can have covered it
    activated: activated ?? null,
    // The first one that took money
    paymentStartedAt: startedAt ?? null,
    // Whether money came in for the time that is open now
    paying,
    // What one payment takes, as it was agreed. null: not known, which is not zero
    pays: free
      ? { amount: 0, currency: CURRENCY, cycle: null }
      : Number.isInteger(plan.priceCents)
        ? { amount: plan.priceCents, currency: CURRENCY, cycle: plan.cycle }
        : null,
    // What is taken next, after its coupon. null: nothing is
    nextPayment: next && { at: next.at, amount: next.cents, currency: CURRENCY },
    // Taken off the next payment. A cancelled plan has none
    nextCoupon:
      free || !coupon || state === "cancelled"
        ? null
        : { code: coupon.code, percent: coupon.percent },
    // Already shortened when it was saved: "Visa •••• 1234", "sa•••@example.com"
    method: free || !method ? null : { ...shownMethod(method), brand: method.brand ?? null },
    // The name on the receipts, for a plan with a way to pay
    payer: free || !method ? null : { type: "parent", name: billedTo ?? name ?? null },
    receipt: receipt ?? null,
  };
}

/**
 * POST /admin/subscriptions/search. A POST although it changes nothing: the search can be a name or
 * an email, and an address ends up in logs. The rows, the count and the totals are of one moment.
 */
export async function searchSubscriptions(req, res) {
  const { search, type, page, limit } = req.body;
  const answer = await atOneMoment(async (session) => {
    const { plans, totals } = await readAccounts(session);
    const filter = {
      $and: [PARENT_ACCOUNTS, ...(search ? [await searched(search, session)] : [])],
    };
    if (type) {
      const ids = [...plans]
        .filter(([, account]) => (type === FREE ? account.type !== FREE : account.type === type))
        .map(([parentId]) => new mongoose.Types.ObjectId(parentId));
      filter.$and.push({ _id: type === FREE ? { $nin: ids } : { $in: ids } });
    }
    const total = await User.countDocuments(filter).session(session);
    // The last activated first, then everyone without a payment, the newest account first
    const { activated, starts, paying: payers } = await payersOf(plans, session);
    const withPlan = (
      await User.find({ $and: [filter, { _id: { $in: [...activated.keys()] } }] })
        .select("name")
        .session(session)
        .lean()
    ).sort(
      (a, b) =>
        activated.get(String(b._id)).at - activated.get(String(a._id)).at ||
        (String(a._id) < String(b._id) ? 1 : -1),
    );
    const from = (page - 1) * limit;
    const users = withPlan.slice(from, from + limit);
    if (users.length < limit)
      users.push(
        ...(await User.find({ $and: [filter, { _id: { $nin: [...activated.keys()] } }] })
          .select("name")
          .sort({ _id: -1 })
          .skip(Math.max(0, from - withPlan.length))
          .limit(limit - users.length)
          .session(session)
          .lean()),
      );
    const receipts = await lastReceipts(
      users.map((user) => user._id),
      session,
    );
    const payingTypes = {};
    for (const parentId of payers) {
      const { type: name } = plans.get(parentId);
      payingTypes[name] = (payingTypes[name] ?? 0) + 1;
    }
    return {
      totals,
      // Of those on a plan. Not a trial, a plan that was given, or one a coupon made free
      paying: { total: payers.size, types: payingTypes },
      total,
      items: users.map((user) => {
        const id = String(user._id);
        return row(user, plans.get(id), {
          activated: activated.get(id),
          startedAt: starts.get(id),
          paying: payers.has(id),
          receipt: receipts.get(id),
        });
      }),
    };
  });
  const types = Object.keys(answer.totals.types);
  res.set("Cache-Control", "no-store").json({
    status: "success",
    ...answer,
    types,
    // The plans can be renamed, added and deleted, so the page gets their names here
    names: Object.fromEntries(types.map((type) => [type, nameOf(type)])),
    timeZone: settings.timeZone,
    page,
    pages: Math.ceil(answer.total / limit),
  });
}

async function familyOf(userId) {
  const user = await User.findOne({ _id: { $eq: String(userId) }, ...PARENT_ACCOUNTS })
    .select("name")
    .lean();
  const family = user && (await Family.findOne({ parentId: user._id }).select("_id").lean());
  if (!family) throw new AppError(404, "Parent not found");
  return { user, family };
}

/** The subscription as an admin saw it. Anything that changes it changes this too. */
const seenOf = (subscription) =>
  subscription
    ? [
        subscription.status,
        subscription.plan.key,
        subscription.plan.cycle,
        subscription.plan.priceCents,
        subscription.periodEnd.toISOString(),
        subscription.cancelledAt?.toISOString() ?? "",
        subscription.resumesAt?.toISOString() ?? "",
        subscription.pendingPlan?.key ?? "",
        subscription.granted ? "granted" : "",
      ].join("/")
    : "none";

const plain = (account) => account?.subscription?.toObject() ?? null;

function assertSeen(subscription, seen) {
  if (seenOf(subscription) !== seen)
    throw new AppError(409, "The plan changed. Check it again", "stale");
}

/** GET /admin/subscriptions/:id: one parent's plan now, for the window that changes it. */
export async function getParentPlan(req, res) {
  const { user, family } = await familyOf(req.params.id);
  const account = await BillingAccount.findOne({ familyId: family._id });
  const subscription = plain(account);
  const now = new Date();
  const live = isLive(subscription, now);
  const { type, state } = accountType(subscription, now);
  res.set("Cache-Control", "no-store").json({
    status: "success",
    id: user._id,
    name: user.name ?? null,
    type,
    state,
    plan: live ? showPlan(subscription.plan) : null,
    periodEnd: live ? subscription.periodEnd : null,
    // Without open time a plan needs its own
    openTime: hasOpenTime(subscription, now),
    canCancel: live,
    seen: seenOf(subscription),
  });
}

/** POST /admin/subscriptions/:id/preview: what a change would do. Changes nothing. */
export async function previewParentPlan(req, res) {
  const { family } = await familyOf(req.params.id);
  const account = await BillingAccount.findOne({ familyId: family._id });
  const subscription = plain(account);
  assertSeen(subscription, req.body.seen);
  const plan = planFrom(req.body.plan);
  const next = changedByAdmin(subscription, plan, {
    months: req.body.months,
    now: new Date(),
    hasMethod: Boolean(account && methodOf(account)),
  });
  res
    .set("Cache-Control", "no-store")
    .json({ status: "success", plan: showPlan(plan), ...outcomeOf(next) });
}

/**
 * Changes a parent's subscription and writes it down, both or neither. `work` gives the new
 * subscription and what the audit log says.
 */
async function changeParentPlan(req, action, work) {
  const { family } = await familyOf(req.params.id);
  return withAccount(family._id, async (account) => {
    const before = plain(account);
    assertSeen(before, req.body.seen);
    await assertNothingPending(family._id);
    // Paid, and not given to the family yet: that would undo this change
    if (await Payment.exists({ familyId: family._id, status: "paid", appliedAt: null }))
      throw new AppError(409, "A payment is still being confirmed", "payment_pending");
    const now = new Date();
    const { next, meta, tell } = work(before, account, now);
    const event = await asActiveAdmin(req, async (session) => {
      await BillingAccount.updateOne(
        { _id: account._id },
        { $set: { subscription: next } },
        { session, runValidators: true },
      );
      return recordAudit({
        actor: req.user,
        action,
        target: { type: "User", id: req.params.id },
        meta: { ...meta, method: "password" },
        session,
      });
    });
    if (!next.coupon) await giveBackKept(before, family._id);
    await tell(account, now);
    return { auditId: event._id, auditedAt: event.createdAt };
  });
}

/** POST /admin/subscriptions/:id/plan: any plan, for any parent. Nothing is charged. */
export async function setParentPlan(req, res) {
  const { plan: choice, months } = req.body;
  const receipt = await changeParentPlan(
    req,
    "subscription.plan_changed",
    (before, account, now) => {
      const plan = planFrom(choice);
      const hasMethod = Boolean(methodOf(account));
      const next = changedByAdmin(before, plan, { months, now, hasMethod });
      const { periodEnd, nextPaymentAt, nextPaymentCents } = outcomeOf(next);
      return {
        next,
        meta: {
          oldValue: planText(before, now),
          newValue: planText(next, now) + (months ? `, +${months} months` : ""),
        },
        tell: () =>
          tellPlan(account, "plan_changed", {
            key: now.toISOString(),
            plan,
            date: nextPaymentAt ?? periodEnd,
            amountCents: nextPaymentCents,
          }),
      };
    },
  );
  res.set("Cache-Control", "no-store").json({ status: "success", ...receipt });
}

/**
 * POST /admin/subscriptions/:id/cancel: at once, or at the end of the open time. A plan with no open
 * time ends at once, as when a parent cancels it. A refund is made on PayPal's site.
 */
export async function cancelParentPlan(req, res) {
  const receipt = await changeParentPlan(req, "subscription.cancelled", (before, _account, now) => {
    if (!isLive(before, now)) throw new AppError(409, "There is no plan", "no_plan");
    const atOnce = req.body.when === "now" || !hasOpenTime(before, now);
    if (!atOnce && before.cancelledAt)
      throw new AppError(409, "It is already cancelled", "already_cancelled");
    const next = atOnce
      ? { ...before, ...endedAt(now) }
      : { ...before, cancelledAt: now, pendingPlan: null, resumesAt: null };
    return {
      next,
      meta: {
        oldValue: planText(before, now),
        newValue: atOnce ? FREE : `ends ${auditDay(before.periodEnd)}`,
      },
      tell: (account) =>
        atOnce
          ? tellPlan(account, "subscription_ended", {
              key: now.toISOString(),
              plan: before.plan,
              date: now,
            })
          : tellPlan(account, "plan_cancelled", {
              key: now.toISOString(),
              plan: before.plan,
              date: before.periodEnd,
            }),
    };
  });
  res.set("Cache-Control", "no-store").json({ status: "success", ...receipt });
}
