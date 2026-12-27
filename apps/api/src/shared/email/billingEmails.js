// The emails about the family's plan: when it starts, changes, renews, pauses or ends, with the receipt
// of a payment, and a payment that did not go through. In MAIL_LANGUAGES, like the others.
// The subject and the preview hold no amount and no plan: a locked phone can show them.
import {
  badge,
  button,
  details,
  greeting,
  heading,
  inMail,
  inText,
  MAIL_LANGUAGES,
  page,
  paragraph,
  section,
  signOff,
} from "./layout.js";
import { dayText } from "./words.js";

const LABELS = {
  ar: {
    number: "رقم الإيصال",
    date: "التاريخ",
    plan: "الخطة",
    with: "الدفع بواسطة",
    seller: "البائع",
    registrationNumber: "رقم التسجيل",
    taxNumber: "الرقم الضريبي",
    address: "العنوان",
    email: "البريد الإلكتروني",
    price: "السعر قبل القسيمة",
    coupon: "القسيمة",
    off: "خصم",
    total: "إجمالي المدفوع",
    refunded: "المبلغ المُعاد",
    next: "المحاولة القادمة",
    ends: "آخر يوم",
    endedOn: "انتهت في",
    renews: "تتجدد في",
    starts: "تبدأ في",
    resumes: "تعود في",
    pays: "الدفعة القادمة",
    amount: "المبلغ",
  },
  en: {
    number: "Receipt number",
    date: "Date",
    plan: "Plan",
    with: "Paid with",
    seller: "Sold by",
    registrationNumber: "Registration number",
    taxNumber: "Tax number",
    address: "Address",
    email: "Email",
    price: "Price before the coupon",
    coupon: "Coupon",
    off: "off",
    total: "Total paid",
    refunded: "Refunded",
    next: "Next try",
    ends: "Last day",
    endedOn: "Ended on",
    renews: "Renews on",
    starts: "Starts on",
    resumes: "Starts again on",
    pays: "Next payment",
    amount: "Amount",
  },
};

const money = (language, cents) =>
  language === "ar" ? `${(cents / 100).toFixed(2)} $` : `$${(cents / 100).toFixed(2)}`;

/**
 * `rows(language)` gives the details; `words` has, for each language, the label above the title, the
 * title, the intro and the button's text.
 */
function billingEmail({ preview, tone, words, rows, url }) {
  const languages = MAIL_LANGUAGES.map((language) => {
    const { label, title, intro, open } = words[language];
    const list = rows(language);
    return {
      html: section(
        language,
        badge(label, tone) +
          heading(title) +
          paragraph(greeting(language, "parent")) +
          paragraph(intro) +
          details(list) +
          button(open, url(language)) +
          signOff(language),
      ),
      text: [
        title,
        "",
        greeting(language, "parent"),
        "",
        intro,
        "",
        ...list.map(([label, value]) => `${label}: ${value}`),
        "",
        `${open}: ${url(language)}`,
      ].join("\n"),
    };
  });
  const subject = inMail({ ar: words.ar.title, en: words.en.title });
  return {
    subject,
    html: page({ title: subject, preview, sections: languages.map((part) => part.html) }),
    text: inText((language) => languages[MAIL_LANGUAGES.indexOf(language)].text),
  };
}

// What a payment did, by its kind (src/features/billing/services/quote.js). "other" is a payment that changed nothing.
const PAID = {
  start: {
    ar: (plan) => ["اشتراككم فعّال", `أهلًا بكم! تم اشتراككم بنجاح في خطة ${plan}.`],
    en: (plan) => [
      "Your subscription is active",
      `Thank you for subscribing to Tibyan Kids. Your ${plan} plan is now active.`,
    ],
  },
  changed: {
    ar: (plan) => ["تم تغيير خطتكم", `خطتكم الآن هي ${plan}.`],
    en: (plan) => [
      "Your plan has been changed",
      `As requested, your subscription has been moved to the ${plan} plan, effective immediately.`,
    ],
  },
  renewal: {
    ar: (plan) => ["تم تجديد اشتراككم", `تجددت خطة ${plan}. شكرًا لبقائكم معنا.`],
    en: (plan) => [
      "Your subscription has been renewed",
      `Your ${plan} plan has been renewed. Thank you for continuing with Tibyan Kids.`,
    ],
  },
  resume: {
    ar: (plan) => ["عاد اشتراككم", `خطة ${plan} فعّالة من جديد.`],
    en: (plan) => [
      "Your subscription is active again",
      `Your ${plan} plan has resumed and is available to your family again.`,
    ],
  },
  other: {
    ar: () => ["تم استلام الدفعة", "شكرًا لكم."],
    en: () => ["Payment received", "We confirm that we have received your payment. Thank you."],
  },
};
PAID.upgrade = PAID.changed;
PAID.switch = PAID.changed;
PAID.due = PAID.renewal;

function paidWords(language, { kind, planNames, amountCents }) {
  const [title, first] = (PAID[kind] ?? PAID.other)[language](planNames[language]);
  const receipt = {
    ar: amountCents
      ? "هذا إيصالكم:"
      : "غطّت القسيمة هذه الدفعة بالكامل. تُخصم الدفعة القادمة من طريقة الدفع المحفوظة في التاريخ أدناه، ما لم تلغوا قبل ذلك. هذا إيصالكم:",
    en: amountCents
      ? "Your receipt is below. Please keep it for your records."
      : "Your coupon covered the full amount, so nothing was charged this time. The next payment will be taken from your saved payment method on the date below, unless you cancel before then. Your receipt is below.",
  };
  return { title, intro: `${first} ${receipt[language]}` };
}

/**
 * @param receipt `kind` is the payment's, or "other"; `renewsAt` is when the next payment is due, or
 *   null when there is none
 */
export const receiptEmail = (receipt) =>
  billingEmail({
    tone: "success",
    preview: inMail({ ar: "إيصال دفعتكم في تبيان كيدز", en: "Your Tibyan Kids receipt" }),
    url: receipt.url,
    words: {
      ar: {
        label: "تم الدفع",
        ...paidWords("ar", receipt),
        open: "عرض الاشتراك",
      },
      en: {
        label: "Paid",
        ...paidWords("en", receipt),
        open: "View subscription",
      },
    },
    rows: (language) => [
      [LABELS[language].number, receipt.receiptNumber],
      [LABELS[language].date, dayText(language, receipt.paidAt, receipt.timeZone)],
      [LABELS[language].plan, receipt.planNames[language]],
      ...(receipt.renewsAt
        ? [[LABELS[language].renews, dayText(language, receipt.renewsAt, receipt.timeZone)]]
        : []),
      ...(Number.isInteger(receipt.nextCents)
        ? [[LABELS[language].pays, money(language, receipt.nextCents)]]
        : []),
      ...(receipt.paidWith ? [[LABELS[language].with, receipt.paidWith]] : []),
      ...(receipt.coupon
        ? [
            [
              LABELS[language].price,
              money(language, receipt.amountCents + receipt.coupon.offCents),
            ],
            [
              `${LABELS[language].coupon} ${receipt.coupon.code}`,
              language === "ar"
                ? `${LABELS.ar.off} ${receipt.coupon.percent}%`
                : `${receipt.coupon.percent}% ${LABELS.en.off}`,
            ],
          ]
        : []),
      [LABELS[language].total, money(language, receipt.amountCents)],
      ...(receipt.seller
        ? [
            [LABELS[language].seller, receipt.seller.name],
            ...["registrationNumber", "taxNumber", "address", "email"]
              .filter((field) => receipt.seller[field])
              .map((field) => [LABELS[language][field], receipt.seller[field]]),
          ]
        : []),
    ],
  });

export const refundEmail = ({ receiptNumber, planNames, paidWith, amountCents, url }) =>
  billingEmail({
    tone: "info",
    preview: inMail({ ar: "اشتراككم في تبيان كيدز", en: "Your Tibyan Kids subscription" }),
    url,
    words: {
      ar: {
        label: "مبلغ مُعاد",
        title: "أعدنا إليكم مبلغًا من دفعتكم",
        intro: "يعود المبلغ إلى طريقة الدفع التي استخدمتموها. قد يحتاج البنك إلى عدة أيام لإظهاره.",
        open: "عرض الاشتراك",
      },
      en: {
        label: "Refund",
        title: "Your refund has been issued",
        intro:
          "We have issued the refund below to your original payment method. Depending on your bank or payment provider, it may take several days to appear.",
        open: "View subscription",
      },
    },
    rows: (language) => [
      ...(receiptNumber ? [[LABELS[language].number, receiptNumber]] : []),
      [LABELS[language].plan, planNames[language]],
      ...(paidWith ? [[LABELS[language].with, paidWith]] : []),
      [LABELS[language].refunded, money(language, amountCents)],
    ],
  });

export const paymentFailedEmail = ({ planNames, nextAttemptAt, timeZone, url }) =>
  billingEmail({
    tone: "ended",
    preview: inMail({ ar: "اشتراككم في تبيان كيدز", en: "Your Tibyan Kids subscription" }),
    url,
    words: {
      ar: {
        label: "يلزم إجراء",
        title: "لم تتم دفعتكم الأخيرة",
        intro: "سنحاول مجددًا، وتبقى خطتكم مفتوحة حتى ذلك الحين. يمكنكم تحديث طريقة الدفع الآن.",
        open: "تحديث طريقة الدفع",
      },
      en: {
        label: "Action needed",
        title: "Your payment was unsuccessful",
        intro:
          "We were unable to process the payment for your subscription. Your plan remains active for now, and we will try again on the date below. To avoid losing access, please check or update your payment method before then.",
        open: "Update payment method",
      },
    },
    rows: (language) => [
      [LABELS[language].plan, planNames[language]],
      [LABELS[language].next, dayText(language, nextAttemptAt, timeZone)],
    ],
  });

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
