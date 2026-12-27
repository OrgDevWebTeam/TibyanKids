// What a parent is told about the family's plan: in the app's inbox and by email, and by email alone
// for what the parent just did on the Subscription page. Telling never stops the payment itself: a problem here only goes to the log.
import Family from "../../accounts/models/Family.js";
import Notification from "../../accounts/models/Notification.js";
import User from "../../accounts/models/User.js";
import { mailer } from "../../../shared/email/mailer.js";
import { familyZone } from "../../../shared/familyZone.js";
import { nameOf } from "./plans.js";
import { nextPaymentOf } from "./quote.js";

/** The plan's name in this language. */
export const planName = (plan, language) => (plan.name ?? nameOf(plan.key))[language];

const TITLES = {
  payment_failed: {
    en: "Your payment was unsuccessful",
    ar: "لم تتم دفعتكم الأخيرة",
  },
  renewal_soon: {
    en: "Your subscription will renew soon",
    ar: "ستتجدد خطتكم قريبًا",
  },
  subscription_ended: {
    en: "Your subscription has ended",
    ar: "انتهت خطتكم",
  },
  // By a platform admin
  plan_changed: {
    en: "Tibyan Kids has changed your plan",
    ar: "غيّر فريق تبيان خطتكم",
  },
  plan_cancelled: {
    en: "Tibyan Kids has cancelled your plan",
    ar: "ألغى فريق تبيان خطتكم",
  },
  payment_refunded: {
    en: "Your refund has been issued",
    ar: "أعدنا إليكم مبلغًا من دفعتكم",
  },
  plan_price_changing: {
    en: "The price of your plan will change",
    ar: "سيتغيّر سعر خطتكم",
  },
};

// By email only: the parent has just done it, and the page shows it
const MAIL_TITLES = {
  trial_started: { en: "Your free trial has started", ar: "بدأت فترتكم التجريبية" },
  trial_changed: { en: "Your plan has been changed", ar: "تم تغيير خطتكم" },
  plan_scheduled: { en: "Your plan change is scheduled", ar: "ستتغير خطتكم" },
  parent_cancelled: { en: "Your subscription has been cancelled", ar: "ألغيتم خطتكم" },
  plan_paused: { en: "Your subscription will be paused", ar: "ستتوقف خطتكم مؤقتًا" },
  plan_resumed: { en: "Your subscription will continue", ar: "تستمر خطتكم" },
};

/** Does the work; a failed notice never stops a payment. */
const safely = (work) =>
  work().catch((error) => console.error("Could not tell a parent about a payment:", error.message));

/** The family's parent, with what a notice needs. */
async function parentOf(familyId) {
  const family = await Family.findById(familyId).select("parentId timeZone").lean();
  const parent = family && (await User.findById(family.parentId).select("email").lean());
  return parent && { userId: parent._id, email: parent.email, timeZone: familyZone(family) };
}

/** Puts a notice in the parent's inbox, once for each `key`. @returns true when it is there. */
const tellInApp = (account, type, key) =>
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

/** Emails a parent about the plan; `date` is its last day, or the next payment's with an amount. */
export const mailPlan = (
  account,
  type,
  { key, plan, date, amountCents = null, resumesAt = null },
) =>
  safely(async () => {
    const parent = await parentOf(account.familyId);
    if (!parent) return;
    await mailer.sendPlanNoticeEmail({
      to: parent.email,
      noticeKey: `${type}/${account._id}/${key}`,
      type,
      title: TITLES[type] ?? MAIL_TITLES[type],
      planNames: { en: planName(plan, "en"), ar: planName(plan, "ar") },
      date,
      amountCents,
      resumesAt,
      timeZone: parent.timeZone,
    });
  });

/** Tells a parent in the app and by email that the plan changes; true when it is in the inbox. */
export async function tellPlan(account, type, about) {
  const told = await tellInApp(account, type, about.key);
  if (!told) return false;
  await mailPlan(account, type, about);
  return true;
}

/** A payment that was too late to be used changed no plan: it is only received. */
function planPaidFor({ subscription }, payment) {
  const { periodEnd } = payment.change;
  const used =
    subscription?.status === "active" && Number(subscription.periodEnd) === Number(periodEnd);
  if (!used) return { kind: "other", renewsAt: null };
  // After a coupon the next payment is another amount, so the receipt says it
  const nextCents = payment.coupon ? (nextPaymentOf(subscription)?.cents ?? null) : null;
  return { kind: payment.kind, renewsAt: periodEnd, nextCents };
}

/** What the payment did to the plan, with the receipt, by email, to the address the parent chose for receipts. */
export const tellPaid = (account, payment) =>
  safely(async () => {
    const parent = await parentOf(account.familyId);
    if (!parent) return;
    await mailer.sendReceiptEmail({
      to: payment.billedTo?.email ?? parent.email,
      paymentId: String(payment._id),
      ...planPaidFor(account, payment),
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

/** Tells the parent that a payment did not go through. */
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
