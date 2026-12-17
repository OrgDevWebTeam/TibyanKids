// What a parent is told about the family's plan: in the app's inbox, and by email for a receipt and a
// payment that failed. Telling never stops the payment itself: a problem here only goes to the log.
import Family from "../Models/Family.js";
import Notification from "../Models/Notification.js";
import User from "../Models/User.js";
import { mailer } from "../utils/mailer.js";
import { familyZone } from "../utils/familyZone.js";

const PLAN_NAMES = {
  starter: { en: "Starter", ar: "البداية" },
  family: { en: "Family", ar: "العائلة" },
  family_plus: { en: "Family+", ar: "العائلة+" },
  custom: { en: "Custom", ar: "المخصّصة" },
};

export const planName = (plan, language) => PLAN_NAMES[plan.key][language];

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
};

const safely = (work) =>
  work().catch((error) => console.error("Could not tell a parent about a payment:", error.message));

async function parentOf(familyId) {
  const family = await Family.findById(familyId).select("parentId timeZone").lean();
  const parent = family && (await User.findById(family.parentId).select("email").lean());
  return parent && { userId: parent._id, email: parent.email, timeZone: familyZone(family) };
}

/** Puts a notice in the parent's inbox, once for each `key`. */
export const tellInApp = (account, type, key) =>
  safely(async () => {
    const parent = await parentOf(account.familyId);
    if (!parent) return;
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
  });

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
      timeZone: parent.timeZone,
    });
  });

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
