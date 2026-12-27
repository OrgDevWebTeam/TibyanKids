// The parent's Subscription page (docs/contracts/subscription.md). The family always comes from
// loadFamily, and every change is made while the family's payments are locked (billingLock.js).
import BillingAccount from "../models/BillingAccount.js";
import Payment from "../models/Payment.js";
import { FREE, auditDay, planLine, planText } from "../services/accountTypes.js";
import { withAccount } from "../services/billingLock.js";
import { assertNothingPending, findPending, methodOf, pay } from "../services/payments.js";
import { paymentMode } from "../services/paymentAccount.js";
import { mailPlan } from "../services/billingNotices.js";
import {
  couponFor,
  giveBackKept,
  holdCoupon,
  keepCoupon,
  withCoupon,
} from "../services/coupons.js";
import { catalog, planForSale } from "../services/plans.js";
import { holderOf, isLive, quoteFor, renewalOf } from "../services/quote.js";
import { endPlan } from "../services/renewals.js";
import { pauseEnd, showAccount, showPayment, showQuote } from "../services/showBilling.js";
import { settings } from "../../../shared/settings/platformSettings.js";
import AppError from "../../../shared/AppError.js";
import { recordAudit } from "../../../shared/security/audit.js";

const PAYMENTS_SHOWN = 200;

/** The PayPal client, or an error while payments are off. */
export const paypalOf = (req) => {
  const client = req.app.locals.paypalClient;
  if (!client) throw new AppError(503, "Payments are not set up yet", "payments_off");
  return client;
};

/** Whether payments are off, in test or live. */
const modeOf = (req) => {
  if (!req.app.locals.paypalClient) return "off";
  return paymentMode() === "live" ? "live" : "test";
};

/** The free trial's days, 0 for a family that had one. */
const trialDaysFor = (account) => (account?.trialUsedAt ? 0 : settings.trialDays);

/** Writes a change of the plan in the audit log. */
export const audit = (req, action, meta) =>
  recordAudit({
    actor: req.user,
    action,
    target: { type: "Family", id: req.family._id },
    meta,
  });

// While a payment is still to come. One that is due already is tried as it is
const COUPON_STATES = ["active", "trialing", "paused"];

/** The plan of the next payment, when a coupon can be typed for it. */
function nextKeyOf(subscription) {
  if (!isLive(subscription)) return null;
  const { status, granted, coupon, plan, pendingPlan } = subscription;
  const open = COUPON_STATES.includes(status) && !granted && !coupon;
  return open ? (pendingPlan ?? plan).key : null;
}

/** Answers with the family's subscription as it is now. */
export async function answer(req, res, extra = {}) {
  const familyId = req.family._id;
  const account = await BillingAccount.findOne({ familyId });
  const pending = await findPending(familyId);
  res.json({
    status: "success",
    ...showAccount(account, {
      pending,
      payments: modeOf(req),
      cards: modeOf(req) === "off" ? null : (req.app.locals.cardPayments ?? null),
      trialDays: settings.trialDays,
      takesCoupon: nextKeyOf(account?.subscription) !== null,
    }),
    ...extra,
  });
}

/** The family's subscription. */
export const getSubscription = (req, res) => answer(req, res);

/** Every plan on sale. */
export function getPlans(_req, res) {
  res.json({ status: "success", ...catalog() });
}

/** GET /api/v1/plans: the plans for anyone, for the landing page. Not the custom plan's rates. */
export function getPublicPlans(_req, res) {
  const { currency, free, plans, cycles } = catalog();
  res.json({ status: "success", currency, free, plans, cycles });
}

/** The family's latest payments. */
export async function getPayments(req, res) {
  const payments = await Payment.find({ familyId: req.family._id, status: { $ne: "pending" } })
    .sort({ createdAt: -1 })
    .limit(PAYMENTS_SHOWN);
  res.json({ status: "success", payments: payments.map(showPayment) });
}

/** What a plan would cost today and next, before the family says yes. */
export async function getQuote(req, res) {
  const account = await BillingAccount.findOne({ familyId: req.family._id });
  const plan = planForSale(req.body.plan, account?.subscription?.plan);
  const now = new Date();
  const quote = await withCoupon(
    quoteFor(account?.subscription, plan, { now, trialDays: trialDaysFor(account) }),
    req.body.coupon,
    { familyId: req.family._id, holder: holderOf(account?.subscription, now), now },
  );
  res.json({ status: "success", quote: showQuote(quote) });
}

/** Buys a plan, changes it, pays one that is due, or starts again after a pause. */
export async function changePlan(req, res) {
  const client = paypalOf(req);
  const { requestId, expectedTodayCents } = req.body;
  // The email about a change without a payment. One with a payment has its receipt (payments.js)
  let mail = null;

  const payment = await withAccount(req.family._id, async (account) => {
    const now = new Date();
    // The same press again, after a lost answer: how it ended, not a second payment
    const before = await Payment.findOne({
      familyId: req.family._id,
      requestKey: { $eq: String(requestId) },
    });
    if (before) return before;
    await assertNothingPending(req.family._id);

    const plan = planForSale(req.body.plan, account.subscription?.plan);
    const quote = await withCoupon(
      quoteFor(account.subscription, plan, { now, trialDays: trialDaysFor(account) }),
      req.body.coupon,
      { familyId: req.family._id, holder: holderOf(account.subscription, now), now },
    );
    if (quote.todayCents !== expectedTodayCents) {
      throw new AppError(409, "The amount has changed, please check it again", "price_changed");
    }
    if (!methodOf(account)) throw new AppError(409, "Add a payment method first", "no_method");

    await audit(req, "billing.plan_changed", {
      oldValue: planText(account.subscription, now),
      newValue:
        planLine(plan) + (quote.kind === "scheduled" ? `, from ${auditDay(quote.startsAt)}` : ""),
    });
    if (quote.kind === "scheduled") {
      await giveBackKept(account.subscription, req.family._id);
      account.subscription.pendingPlan = plan;
      account.subscription.coupon = null;
      mail = planMail(account, "plan_scheduled", {
        plan,
        date: quote.startsAt,
        amountCents: quote.nextPaymentCents,
      });
      return null;
    }
    // A coupon for all of it is a payment of 0, with its receipt. A trial has none
    const covered = quote.coupon && quote.kind !== "trial";
    if (quote.todayCents === 0 && !covered) {
      if (quote.coupon) {
        await holdCoupon(quote.coupon.code, req.family._id);
        await keepCoupon(quote.coupon.code, req.family._id);
        // It comes off the first payment after the trial, and is written down as used then
        await audit(req, "billing.coupon_added", couponMeta(quote.coupon));
      }
      await giveBackKept(account.subscription, req.family._id, quote.coupon?.code);
      const inTrial =
        isLive(account.subscription, now) && account.subscription.status === "trialing";
      account.subscription = quote.change;
      account.trialUsedAt ??= now;
      mail = planMail(account, inTrial ? "trial_changed" : "trial_started", nextOf(account));
      return null;
    }
    const paid = await pay(client, account, { quote, requestKey: requestId, now });
    // A family that paid has started: a trial later would be a second start
    if (paid.status === "paid") account.trialUsedAt ??= now;
    return paid;
  });
  await answer(req, res, { payment: payment && showPayment(payment) });
  await mail?.();
}

/** An email to send once the change is saved and answered: what it says is read now. */
const planMail = (account, type, about) => {
  const { _id, familyId } = account;
  return () => mailPlan({ _id, familyId }, type, { key: new Date().toISOString(), ...about });
};

/** The plan, the day and the amount of the next payment. */
function nextOf({ subscription }) {
  const date = subscription.periodEnd;
  const next = renewalOf(subscription, date);
  return { plan: next.change.plan, date, amountCents: next.todayCents };
}

/** A coupon for the audit log. */
const couponMeta = ({ code, percent }) => ({ field: code, newValue: `${percent}% off` });

/** The subscription as a plain object. */
const plainOf = ({ subscription }) => subscription.toObject?.() ?? subscription;

/** The plan before and after, for the audit log. */
const planBoth = (before, after) => ({ oldValue: planText(before), newValue: planText(after) });

/** Changes the family's plan and audits it; `work` may give an email to send after the answer. */
const changing = (action, work, metaOf) => async (req, res) => {
  const mail = await withAccount(req.family._id, async (account) => {
    if (!isLive(account.subscription)) throw new AppError(409, "There is no plan", "no_plan");
    await assertNothingPending(req.family._id);
    const before = plainOf(account);
    const about = await work(account, req);
    await audit(req, action, metaOf(before, plainOf(account)));
    return about;
  });
  await answer(req, res);
  await mail?.();
};

/** DELETE …/pending-change: stays on the plan instead of moving to the smaller one. */
export const keepPlan = changing(
  "billing.plan_changed",
  async (account, req) => {
    await giveBackKept(account.subscription, req.family._id);
    account.subscription.pendingPlan = null;
    account.subscription.coupon = null;
  },
  (before, after) => ({
    oldValue: before.pendingPlan ? planLine(before.pendingPlan) : planText(before),
    newValue: planText(after),
  }),
);

/** POST …/coupon: a coupon off the next payment of the plan the family has. */
export const addCoupon = changing(
  "billing.coupon_added",
  async (account, req) => {
    const { subscription } = account;
    const familyId = req.family._id;
    const key = nextKeyOf(subscription);
    if (!key) throw new AppError(409, "There is no payment for a coupon", "coupon_invalid");
    const now = new Date();
    const holder = holderOf(subscription, now);
    const { code, percent } = await couponFor(req.body.coupon, key, { familyId, holder, now });
    await holdCoupon(code, familyId);
    await keepCoupon(code, familyId);
    subscription.coupon = { code, percent };
  },
  (_before, after) => couponMeta(after.coupon),
);

/** DELETE …/coupon: not for the next payment after all, so the family can use it another time. */
export const removeCoupon = changing(
  "billing.coupon_removed",
  async (account, req) => {
    if (!COUPON_STATES.includes(account.subscription.status))
      throw new AppError(409, "This payment is due already", "not_active");
    await giveBackKept(account.subscription, req.family._id);
    account.subscription.coupon = null;
  },
  ({ coupon }) => (coupon ? couponMeta(coupon) : undefined),
);

/** POST …/cancel: the plan stays open until the end of the paid time, and is not paid again. */
export const cancelPlan = changing(
  "billing.cancelled",
  async (account, req) => {
    const { subscription } = account;
    if (subscription.cancelledAt) return;
    const now = new Date();
    subscription.cancelledAt = now;
    subscription.cancelReason = req.body.reason ?? null;
    subscription.cancelDetails = req.body.details ?? "";
    subscription.pendingPlan = null;
    // Nothing is paid for the time now, so there is nothing left to keep open
    if (subscription.status === "past_due" || subscription.status === "paused") {
      const { plan } = subscription;
      await endPlan(account, now, { tell: false });
      return planMail(account, "subscription_ended", { plan, date: now });
    }
    subscription.resumesAt = null;
    return planMail(account, "parent_cancelled", {
      plan: subscription.plan,
      date: subscription.periodEnd,
    });
  },
  (before, after) => ({
    oldValue: planText(before),
    newValue: after.status === "ended" ? FREE : `ends ${auditDay(after.periodEnd)}`,
  }),
);

/** POST …/pause: no payments and no lessons from the end of the paid time, for 1 to 3 months. */
export const pausePlan = changing(
  "billing.paused",
  (account, req) => {
    const { subscription } = account;
    if (subscription.status !== "active" || subscription.cancelledAt || subscription.granted) {
      throw new AppError(409, "Only an active plan can be paused", "not_active");
    }
    subscription.resumesAt = pauseEnd(subscription, req.body.months);
    subscription.pendingPlan = null;
    return planMail(account, "plan_paused", {
      plan: subscription.plan,
      date: subscription.periodEnd,
      resumesAt: subscription.resumesAt,
    });
  },
  (before, after) => ({
    oldValue: planText(before),
    newValue: `paused, from ${auditDay(after.periodEnd)}, until ${auditDay(after.resumesAt)}`,
  }),
);

/**
 * POST …/resume: takes back a cancellation or a pause that has not started. For a plan an admin gave,
 * the parent agrees to pay for it from its last day on. Nothing is paid now.
 */
export const resumePlan = changing(
  "billing.resumed",
  (account) => {
    const { subscription } = account;
    if (subscription.status === "paused") {
      throw new AppError(409, "Starting again now needs a payment", "payment_needed");
    }
    if (subscription.granted && !subscription.cancelledAt) {
      if (!methodOf(account)) throw new AppError(409, "Add a payment method first", "no_method");
      subscription.granted = false;
    }
    subscription.cancelledAt = null;
    subscription.cancelReason = null;
    subscription.cancelDetails = "";
    subscription.resumesAt = null;
    return planMail(account, "plan_resumed", nextOf(account));
  },
  planBoth,
);
