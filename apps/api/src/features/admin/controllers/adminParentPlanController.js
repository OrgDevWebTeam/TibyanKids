import BillingAccount from "../../billing/models/BillingAccount.js";
import Family from "../../accounts/models/Family.js";
import Payment from "../../billing/models/Payment.js";
import User from "../../accounts/models/User.js";
import { changedByAdmin, hasOpenTime, outcomeOf } from "../../billing/services/adminChange.js";
import { withAccount } from "../../billing/services/billingLock.js";
import { tellPlan } from "../../billing/services/billingNotices.js";
import { giveBackKept } from "../../billing/services/coupons.js";
import { assertNothingPending, methodOf } from "../../billing/services/payments.js";
import { planFrom } from "../../billing/services/plans.js";
import { isLive } from "../../billing/services/quote.js";
import { endedAt } from "../../billing/services/renewals.js";
import { showPlan } from "../../billing/services/showBilling.js";
import {
  FREE,
  PARENT_ACCOUNTS,
  accountType,
  auditDay,
  planText,
} from "../../billing/services/accountTypes.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";
import { asActiveAdmin } from "../services/adminUsers.js";

/** The parent and their family, or 404. */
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

/** The family's subscription as a plain object, or null. */
const plain = (account) => account?.subscription?.toObject() ?? null;

/** Refuses the change when the plan is not the one the admin was looking at. */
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

/** Changes a parent's subscription and audits it, both or neither; `work` gives what is new. */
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

/** Cancels a parent's plan, at once or at the end of the open time. */
export async function cancelParentPlan(req, res) {
  // A refund is made on PayPal's site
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
