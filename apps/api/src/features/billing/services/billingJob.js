// Runs every few minutes: renews the plans whose time has come, tries failed payments again, and asks
// PayPal about payments whose answer was lost. Two servers can run it at once (billingLock.js).
import BillingAccount from "../models/BillingAccount.js";
import Family from "../../accounts/models/Family.js";
import Payment from "../models/Payment.js";
import AppError from "../../../shared/AppError.js";
import { withAccount } from "./billingLock.js";
import { addDaysTo } from "./periods.js";
import { applyPayment, confirmPayment, findPending } from "./payments.js";
import { tellPlan } from "./billingNotices.js";
import { refreshPayments } from "./paymentAccount.js";
import { refreshPlans } from "./planSettings.js";
import { PRICE_NOTICE_DAYS, dueDateOf, offOf, pricesOf, renewalOf } from "./quote.js";
import { moveOn } from "./renewals.js";

const EVERY_MS = 5 * 60 * 1000;
const BATCH = 200;
// A request that is still waiting for PayPal is left alone
const SETTLE_AFTER_MS = 2 * 60 * 1000;
// Every payment is told before it is taken, also the one of a plan paid every month
const NOTICE_DAYS = 7;
// A higher price is told from two weeks before it is paid. In the last week it is too late, and the
// old price stays for one more payment (quote.js).
const PRICE_NOTICE_FROM_DAYS = 14;

/** One family's problem never stops the others. */
async function eachFamily(familyIds, work) {
  for (const familyId of familyIds) {
    try {
      await withAccount(familyId, work);
    } catch (error) {
      // Busy: the family is changing its plan right now, so the next run does it
      if (!(error instanceof AppError)) console.error("Billing failed:", error.message);
    }
  }
}

/** Asks PayPal about payments that had no clear answer. */
async function settlePending(client, now = new Date()) {
  const open = { $or: [{ status: "pending" }, { status: "paid", appliedAt: null }] };
  const old = { createdAt: { $lt: new Date(now - SETTLE_AFTER_MS) } };
  const familyIds = await Payment.distinct("familyId", {
    ...open,
    ...old,
    familyId: { $ne: null },
  });
  await eachFamily(familyIds.slice(0, BATCH), async (account) => {
    const unused = await Payment.findOne({
      familyId: account.familyId,
      status: "paid",
      appliedAt: null,
    });
    if (unused) await applyPayment(account, unused);
    const pending = await findPending(account.familyId);
    if (pending) await confirmPayment(client, account, pending, now);
  });
}

/** Renews, changes or ends the plans whose time is over. */
async function moveDuePlans(client, now = new Date()) {
  const due = await BillingAccount.find({
    $or: [
      {
        "subscription.status": { $in: ["active", "trialing"] },
        "subscription.periodEnd": { $lte: now },
      },
      { "subscription.status": "past_due", "subscription.nextAttemptAt": { $lte: now } },
      { "subscription.status": "paused", "subscription.resumesAt": { $lte: now } },
    ],
  })
    .select("familyId")
    .limit(BATCH)
    .lean();
  // A suspended family cannot use the app, so it does not pay either
  const active = await Family.distinct("_id", {
    _id: { $in: due.map((account) => account.familyId) },
    status: "active",
  });
  await eachFamily(active, async (account) => {
    if (await findPending(account.familyId)) return;
    await moveOn(client, account, now);
  });
}

/** Tells parents some days before a payment is taken. */
async function tellBeforeRenewal(now = new Date()) {
  const soon = await BillingAccount.find({
    "subscription.periodEnd": { $gt: now, $lte: addDaysTo(now, NOTICE_DAYS) },
    "subscription.cancelledAt": null,
    "subscription.resumesAt": null,
    "subscription.granted": { $ne: true },
    "subscription.status": { $in: ["trialing", "active"] },
    $expr: { $ne: ["$subscription.toldAbout", "$subscription.periodEnd"] },
  })
    .select("familyId subscription")
    .limit(BATCH)
    .lean();
  for (const account of soon) {
    try {
      const { periodEnd } = account.subscription;
      const next = renewalOf(account.subscription, periodEnd);
      await tellPlan(account, "renewal_soon", {
        key: periodEnd.toISOString(),
        plan: next.change.plan,
        date: periodEnd,
        amountCents: next.todayCents,
      });
      await BillingAccount.updateOne(
        { _id: account._id, "subscription.periodEnd": periodEnd },
        { $set: { "subscription.toldAbout": periodEnd } },
      );
    } catch (error) {
      console.error("Could not tell a family about a renewal:", error.message);
    }
  }
}

/** Tells the families whose next payment is higher than what they agreed to. */
async function tellPriceRises(now = new Date()) {
  const soon = {
    $gte: addDaysTo(now, PRICE_NOTICE_DAYS),
    $lte: addDaysTo(now, PRICE_NOTICE_FROM_DAYS),
  };
  const accounts = BillingAccount.find({
    "subscription.status": { $in: ["trialing", "active", "paused"] },
    "subscription.cancelledAt": null,
    "subscription.granted": { $ne: true },
    $or: [
      { "subscription.resumesAt": null, "subscription.periodEnd": soon },
      { "subscription.resumesAt": soon },
    ],
  })
    .lean()
    .cursor();
  for await (const account of accounts) {
    try {
      const { subscription } = account;
      const { agreed, today } = pricesOf(subscription);
      if (today.priceCents <= agreed.priceCents) continue;
      if (subscription.priceNotice?.priceCents >= today.priceCents) continue;
      const dueAt = dueDateOf(subscription);
      const told = await tellPlan(account, "plan_price_changing", {
        key: `${dueAt.toISOString()}/${today.priceCents}`,
        plan: today,
        date: dueAt,
        amountCents: today.priceCents - offOf(today.priceCents, subscription.coupon),
      });
      // Not told: the old price stays, and the next run tries again
      if (!told) continue;
      await BillingAccount.updateOne(
        { _id: account._id, "subscription.periodEnd": subscription.periodEnd },
        { $set: { "subscription.priceNotice": { priceCents: today.priceCents, toldAt: now } } },
      );
    } catch (error) {
      console.error("Could not tell a family about a price:", error.message);
    }
  }
}

/** One run of the billing job. */
export async function runBilling(client, now = new Date()) {
  // First, and without them nothing runs: a payment is never worked out from old prices
  await refreshPlans();
  await settlePending(client, now);
  await moveDuePlans(client, now);
  await tellBeforeRenewal(now);
  await tellPriceRises(now);
}

/** Runs the billing job now and then, one run at a time. */
export function startBilling(locals) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      // Payments can be turned on, off or moved while the server runs
      await refreshPayments(locals);
      if (locals.paypalClient) await runBilling(locals.paypalClient);
    } catch (error) {
      console.error("The billing job failed:", error.message);
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(run, EVERY_MS).unref();
}
