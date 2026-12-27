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

export const LABELS = {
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

/** The amount as each language writes it. */
export const money = (language, cents) =>
  language === "ar" ? `${(cents / 100).toFixed(2)} $` : `$${(cents / 100).toFixed(2)}`;

/** One email about money: the words of each language around the details. */
export function billingEmail({ preview, tone, words, rows, url }) {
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

/** The receipt's words, by what was paid. */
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

/** The receipt of a payment, with the date of the next one. */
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

/** Money was given back. */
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

/** A payment did not go through. */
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
