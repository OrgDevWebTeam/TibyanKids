// The emails about the family's plan: a receipt, and a payment that did not go through. Both
// languages in one email, like the others. The subject and the preview hold no amount and no plan.
import { button, details, heading, page, paragraph, section } from "./layout.js";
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
    pays: "Next payment",
    amount: "Amount",
  },
};

const money = (language, cents) =>
  language === "ar" ? `${(cents / 100).toFixed(2)} $` : `$${(cents / 100).toFixed(2)}`;

/** `rows(language)` gives the details; `words` has, for each language, title, intro and open. */
function billingEmail({ preview, words, rows, url }) {
  const languages = ["ar", "en"].map((language) => {
    const { title, intro, open } = words[language];
    const list = rows(language);
    return {
      html: section(
        language,
        heading(title) + paragraph(intro) + details(list) + button(open, url(language)),
      ),
      text: [
        title,
        intro,
        "",
        ...list.map(([label, value]) => `${label}: ${value}`),
        "",
        `${open}: ${url(language)}`,
      ].join("\n"),
    };
  });
  const subject = `${words.ar.title} · ${words.en.title}`;
  return {
    subject,
    html: page({ title: subject, preview, sections: languages.map((part) => part.html) }),
    text: `${languages.map((part) => part.text).join("\n\n----------\n\n")}\n`,
  };
}

export const receiptEmail = (receipt) =>
  billingEmail({
    preview: "إيصال دفعتكم في تبيان كيدز · Your Tibyan Kids receipt",
    url: receipt.url,
    words: {
      ar: {
        title: receipt.amountCents ? "تم استلام الدفعة" : "غطّت القسيمة دفعتكم بالكامل",
        intro: "شكرًا لكم. هذا إيصالكم:",
        open: "عرض الاشتراك",
      },
      en: {
        title: receipt.amountCents ? "Payment received" : "Your coupon covered the whole payment",
        intro: "Thank you. Here is your receipt:",
        open: "See your subscription",
      },
    },
    rows: (language) => [
      [LABELS[language].number, receipt.receiptNumber],
      [LABELS[language].date, dayText(language, receipt.paidAt, receipt.timeZone)],
      [LABELS[language].plan, receipt.planNames[language]],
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
    preview: "اشتراككم في تبيان كيدز · Your Tibyan Kids subscription",
    url,
    words: {
      ar: {
        title: "أعدنا إليكم مبلغًا من دفعتكم",
        intro: "يعود المبلغ إلى طريقة الدفع التي استخدمتموها. قد يحتاج البنك إلى عدة أيام لإظهاره.",
        open: "عرض الاشتراك",
      },
      en: {
        title: "We refunded your payment",
        intro:
          "The money goes back to the payment method you used. Your bank may need several days to show it.",
        open: "See your subscription",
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
    preview: "اشتراككم في تبيان كيدز · Your Tibyan Kids subscription",
    url,
    words: {
      ar: {
        title: "لم تتم دفعتكم الأخيرة",
        intro: "سنحاول مجددًا، وتبقى خطتكم مفتوحة حتى ذلك الحين. يمكنكم تحديث طريقة الدفع الآن.",
        open: "تحديث طريقة الدفع",
      },
      en: {
        title: "Your last payment didn't go through",
        intro:
          "We'll try again, and your plan stays open until then. You can update your payment method now.",
        open: "Update payment method",
      },
    },
    rows: (language) => [
      [LABELS[language].plan, planNames[language]],
      [LABELS[language].next, dayText(language, nextAttemptAt, timeZone)],
    ],
  });

const PLAN_NOTICES = {
  plan_changed: {
    ar: "لم يُخصم منكم أي مبلغ الآن. هذه خطتكم الآن:",
    en: "Nothing was charged now. This is your plan from today:",
  },
  plan_cancelled: {
    ar: "لن نخصم منكم أي مبلغ آخر لهذه الخطة.",
    en: "You won't be charged for this plan again.",
  },
  plan_price_changing: {
    ar: "سيُطبّق السعر الجديد في دفعتكم القادمة. يمكنكم تغيير خطتكم أو إلغاؤها قبل ذلك.",
    en: "Your next payment is at the new price. You can change or cancel your plan before then.",
  },
};

/** A plan that a platform admin changed or cancelled, or whose price goes up. */
export const planNoticeEmail = ({ type, title, planNames, date, amountCents, timeZone, url }) =>
  billingEmail({
    preview: "اشتراككم في تبيان كيدز · Your Tibyan Kids subscription",
    url,
    words: {
      ar: { title: title.ar, intro: PLAN_NOTICES[type].ar, open: "عرض الاشتراك" },
      en: { title: title.en, intro: PLAN_NOTICES[type].en, open: "See your subscription" },
    },
    rows: (language) => [
      [LABELS[language].plan, planNames[language]],
      [LABELS[language][amountCents === null ? "ends" : "pays"], dayText(language, date, timeZone)],
      ...(amountCents === null ? [] : [[LABELS[language].amount, money(language, amountCents)]]),
    ],
  });
