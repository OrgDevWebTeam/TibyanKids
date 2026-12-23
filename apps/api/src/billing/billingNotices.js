// What a parent is told about the family's plan: in the app's inbox, and by email for a receipt and a
// payment that failed. Telling never stops the payment itself: a problem here only goes to the log.
import Family from "../Models/Family.js";
import Notification from "../Models/Notification.js";
import User from "../Models/User.js";
import { mailer } from "../utils/mailer.js";
import { familyZone } from "../utils/familyZone.js";
import { nameOf } from "./plans.js";

export const planName = (plan, language) => (plan.name ?? nameOf(plan.key))[language];

const TITLES = {
  payment_failed: {
    en: "Your last payment didn't go through",
    ar: "لم تتم دفعتكم الأخيرة",
  },
  renewal_soon: {
    en: "Your plan renews soon",
    ar: "ستتجدد خطتكم قريبًا",
  },
  subscription_ended: {
    en: "Your plan has ended",
    ar: "انتهت خطتكم",
  },
  // By a platform admin
  plan_changed: {
    en: "Tibyan changed your plan",
    ar: "غيّر فريق تبيان خطتكم",
  },
  plan_cancelled: {
    en: "Tibyan cancelled your plan",
    ar: "ألغى فريق تبيان خطتكم",
  },
  payment_refunded: {
    en: "We refunded your payment",
    ar: "أعدنا إليكم مبلغًا من دفعتكم",
  },
  plan_price_changing: {
    en: "The price of your plan is changing",
    ar: "سيتغيّر سعر خطتكم",
  },
};

const safely = (work) =>
  work().catch((error) => console.error("Could not tell a parent about a payment:", error.message));

async function parentOf(familyId) {
  const family = await Family.findById(familyId).select("parentId timeZone").lean();
  const parent = family && (await User.findById(family.parentId).select("email").lean());
  return parent && { userId: parent._id, email: parent.email, timeZone: familyZone(family) };
}

/** Puts a notice in the parent's inbox, once for each `key`. @returns true when it is there. */
export const tellInApp = (account, type, key) =>
  safely(async () => {
    const parent = await parentOf(account.familyId);
    if (!parent) return false;
    try {
      await Notification.create({
        userId: parent.userId,
        familyId: account.familyId,
        type,
        title: TITLES[type],
        reminderKey: `${type}/${key}`,
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
    }
    return true;
  });

/**
 * Tells a parent in the app and by email that the plan or its price changes. `date` is the plan's
 * last day, or the day of the next payment when there is an `amountCents`.
 * @returns true when it is in the parent's inbox
 */
export async function tellPlan(account, type, { key, plan, date, amountCents = null }) {
  const told = await tellInApp(account, type, key);
  if (!told) return false;
  await safely(async () => {
    const parent = await parentOf(account.familyId);
    if (!parent) return;
    await mailer.sendPlanNoticeEmail({
      to: parent.email,
      noticeKey: `${type}/${account._id}/${key}`,
      type,
      title: TITLES[type],
      planNames: { en: planName(plan, "en"), ar: planName(plan, "ar") },
      date,
      amountCents,
      timeZone: parent.timeZone,
    });
  });
  return true;
}

/** The receipt, by email, to the address the parent chose for receipts. */
export const tellPaid = (account, payment) =>
  safely(async () => {
    const parent = await parentOf(account.familyId);
    if (!parent) return;
    await mailer.sendReceiptEmail({
      to: payment.billedTo?.email ?? parent.email,
      paymentId: String(payment._id),
      receiptNumber: payment.receiptNumber,
      paidAt: payment.paidAt,
      planNames: { en: planName(payment.plan, "en"), ar: planName(payment.plan, "ar") },
      paidWith: payment.paidWith,
      amountCents: payment.amountCents,
      coupon: payment.coupon
        ? {
            code: payment.coupon.code,
            percent: payment.coupon.percent,
            offCents: payment.coupon.offCents,
          }
        : null,
      seller: payment.seller ?? null,
      timeZone: parent.timeZone,
    });
  });

/** Money that went back: `cents` now, `totalCents` of this payment in all. */
export async function tellRefunded(payment, cents, totalCents) {
  if (!payment.familyId) return;
  const key = `${payment._id}-${totalCents}`;
  if (!(await tellInApp(payment, "payment_refunded", key))) return;
  await safely(async () => {
    const parent = await parentOf(payment.familyId);
    if (!parent) return;
    await mailer.sendRefundEmail({
      to: payment.billedTo?.email ?? parent.email,
      refundKey: key,
      receiptNumber: payment.receiptNumber,
      planNames: { en: planName(payment.plan, "en"), ar: planName(payment.plan, "ar") },
      paidWith: payment.paidWith,
      amountCents: cents,
    });
  });
}

export async function tellFailed(account, payment) {
  const key = String(payment?._id ?? `${account._id}-${account.subscription.failedAttempts}`);
  await tellInApp(account, "payment_failed", key);
  await safely(async () => {
    const parent = await parentOf(account.familyId);
    if (!parent) return;
    const { subscription } = account;
    await mailer.sendPaymentFailedEmail({
      to: parent.email,
      paymentId: key,
      planNames: { en: planName(subscription.plan, "en"), ar: planName(subscription.plan, "ar") },
      nextAttemptAt: subscription.nextAttemptAt,
      timeZone: parent.timeZone,
    });
  });
}
