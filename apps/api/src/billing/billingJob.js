// Runs every few minutes: renews the plans whose time has come, tries failed payments again, and asks
// PayPal about payments whose answer was lost. Two servers can run it at once (billingLock.js).
import BillingAccount from "../Models/BillingAccount.js";
import Family from "../Models/Family.js";
import Payment from "../Models/Payment.js";
import AppError from "../utils/AppError.js";
import { withAccount } from "./billingLock.js";
import { addDaysTo } from "./periods.js";
import { applyPayment, confirmPayment, findPending } from "./payments.js";
import { tellInApp } from "./billingNotices.js";
import { moveOn } from "./renewals.js";

const EVERY_MS = 5 * 60 * 1000;
const BATCH = 200;
// A request that is still waiting for PayPal is left alone
const SETTLE_AFTER_MS = 2 * 60 * 1000;
// A plan paid every month is expected. A longer one, or the end of a trial, is easy to forget.
const NOTICE_DAYS = 7;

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

export async function settlePending(client, now = new Date()) {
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

export async function moveDuePlans(client, now = new Date()) {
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

export async function tellBeforeRenewal(now = new Date()) {
  const soon = await BillingAccount.find({
    "subscription.periodEnd": { $gt: now, $lte: addDaysTo(now, NOTICE_DAYS) },
    "subscription.cancelledAt": null,
    "subscription.resumesAt": null,
    $or: [
      { "subscription.status": "trialing" },
      { "subscription.status": "active", "subscription.plan.cycle": { $ne: "monthly" } },
    ],
    $expr: { $ne: ["$subscription.toldAbout", "$subscription.periodEnd"] },
  })
    .select("familyId subscription.periodEnd")
    .limit(BATCH)
    .lean();
  for (const account of soon) {
    const { periodEnd } = account.subscription;
    await tellInApp(account, "renewal_soon", periodEnd.toISOString());
    await BillingAccount.updateOne(
      { _id: account._id, "subscription.periodEnd": periodEnd },
      { $set: { "subscription.toldAbout": periodEnd } },
    );
  }
}

export async function runBilling(client, now = new Date()) {
  await settlePending(client, now);
  await moveDuePlans(client, now);
  await tellBeforeRenewal(now);
}

export function startBilling(client) {
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await runBilling(client);
    } catch (error) {
      console.error("The billing job failed:", error.message);
    } finally {
      running = false;
    }
  };
  void run();
  setInterval(run, EVERY_MS).unref();
}
