import { inMail } from "./layout.js";
import { dayText } from "./words.js";
import { LABELS, money, billingEmail } from "./billingEmails.js";

// The label above the title, and the line under it. `dateLabel` is what the date is, when it is not
// the last day or the day of the next payment.
const PLAN_NOTICES = {
  plan_changed: {
    tone: "info",
    label: { ar: "تغيير", en: "Changed" },
    ar: "لم يُخصم منكم أي مبلغ الآن. هذه خطتكم الآن:",
    en: "The Tibyan Kids team has changed your subscription. The new plan applies from today, and no payment was taken for this change. The details are below.",
  },
  plan_cancelled: {
    tone: "ended",
    label: { ar: "ملغاة", en: "Cancelled" },
    ar: "لن نخصم منكم أي مبلغ آخر لهذه الخطة.",
    en: "The Tibyan Kids team has cancelled your subscription. No further payments will be taken for this plan. The details are below.",
  },
  plan_price_changing: {
    tone: "soon",
    label: { ar: "سعر جديد", en: "New price" },
    ar: "سيُطبّق السعر الجديد في دفعتكم القادمة. يمكنكم تغيير خطتكم أو إلغاؤها قبل ذلك.",
    en: "We are writing to let you know that the price of your plan will change. The new price applies from your next payment, shown below. If you do not wish to continue at this price, you can change or cancel your plan before that date.",
  },
  renewal_soon: {
    tone: "soon",
    label: { ar: "تذكير", en: "Reminder" },
    ar: "لا يلزمكم فعل أي شيء. يمكنكم تغيير خطتكم أو إلغاؤها قبل هذا اليوم.",
    en: "This is a reminder that your subscription will renew automatically on the date below. No action is needed to continue. If you do not wish to renew, please change or cancel your plan before that date.",
    dateLabel: "renews",
  },
  subscription_ended: {
    tone: "ended",
    label: { ar: "انتهت", en: "Ended" },
    ar: "لم تعد هذه الخطة فعّالة، ولن نخصم منكم أي مبلغ آخر لها. لعائلتكم الآن ما تتيحه الخطة المجانية فقط، أما الدروس الأسبوعية الزائدة عنها فتتوقف حتى تشتركوا من جديد.",
    en: "Your subscription has ended, and no further payments will be taken for it. Your family now has the features of the free plan, and your children's progress is kept. Weekly sessions that the free plan does not include will not take place unless you subscribe again.",
    dateLabel: "endedOn",
  },
  trial_started: {
    tone: "success",
    label: { ar: "فترة تجريبية", en: "Free trial" },
    ar: "أهلًا بكم! لم يُخصم منكم أي مبلغ. تبدأ الدفعات بعد انتهاء الفترة التجريبية:",
    en: "Thank you for choosing Tibyan Kids. Your free trial has started, and nothing was charged today. Unless you cancel before the trial ends, your first payment will be taken on the date below.",
  },
  trial_changed: {
    tone: "info",
    label: { ar: "تغيير", en: "Changed" },
    ar: "تستمر فترتكم التجريبية مع الخطة الجديدة. لم يُخصم منكم أي مبلغ.",
    en: "Your free trial continues with the new plan. Nothing was charged today.",
  },
  plan_scheduled: {
    tone: "info",
    label: { ar: "تغيير قادم", en: "Coming change" },
    ar: "تبقى خطتكم الحالية مفتوحة حتى ذلك اليوم، ثم تبدأ هذه الخطة. لم يُخصم منكم أي مبلغ الآن.",
    en: "We have recorded your request to change plans. Your current plan remains active until the date below, when the new plan starts. Nothing was charged today.",
    dateLabel: "starts",
  },
  parent_cancelled: {
    tone: "ended",
    label: { ar: "ملغاة", en: "Cancelled" },
    ar: "تبقى خطتكم مفتوحة حتى آخر يوم فيها، ولن نخصم منكم أي مبلغ بعد ذلك. يمكنكم التراجع عن الإلغاء قبل هذا اليوم.",
    en: "We confirm that your subscription has been cancelled. You keep full access until the last day shown below, and no further payments will be taken. If you change your mind, you can resume your plan before that date.",
  },
  plan_paused: {
    tone: "info",
    label: { ar: "إيقاف مؤقت", en: "Paused" },
    ar: "تبقى خطتكم مفتوحة حتى آخر يوم مدفوع، ثم تتوقف دون دفعات أو جلسات حتى تعود.",
    en: "We confirm that your subscription will be paused. Your plan remains active until the last paid day shown below. During the pause no payments are taken, and your family has the features of the free plan. Your plan and its payments restart automatically on the date shown.",
  },
  plan_resumed: {
    tone: "success",
    label: { ar: "فعّالة", en: "Active" },
    ar: "تستمر خطتكم كالمعتاد. لم يُخصم منكم أي مبلغ الآن.",
    en: "We confirm that your subscription will continue as normal. Nothing was charged today. Your next payment is shown below.",
  },
};

/**
 * News about a plan without a payment. `date` is its last day, or the day of the next payment when
 * there is an `amountCents`; `resumesAt` is when a paused one starts again.
 */
export const planNoticeEmail = ({
  type,
  title,
  planNames,
  date,
  amountCents,
  resumesAt = null,
  timeZone,
  url,
}) =>
  billingEmail({
    tone: PLAN_NOTICES[type].tone,
    preview: inMail({ ar: "اشتراككم في تبيان كيدز", en: "Your Tibyan Kids subscription" }),
    url,
    words: {
      ar: {
        label: PLAN_NOTICES[type].label.ar,
        title: title.ar,
        intro: PLAN_NOTICES[type].ar,
        open: "عرض الاشتراك",
      },
      en: {
        label: PLAN_NOTICES[type].label.en,
        title: title.en,
        intro: PLAN_NOTICES[type].en,
        open: "View subscription",
      },
    },
    rows: (language) => [
      [LABELS[language].plan, planNames[language]],
      [
        LABELS[language][PLAN_NOTICES[type].dateLabel ?? (amountCents === null ? "ends" : "pays")],
        dayText(language, date, timeZone),
      ],
      ...(resumesAt ? [[LABELS[language].resumes, dayText(language, resumesAt, timeZone)]] : []),
      ...(amountCents === null ? [] : [[LABELS[language].amount, money(language, amountCents)]]),
    ],
  });
