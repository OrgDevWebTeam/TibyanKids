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
    total: "إجمالي المدفوع",
    next: "المحاولة القادمة",
  },
  en: {
    number: "Receipt number",
    date: "Date",
    plan: "Plan",
    with: "Paid with",
    total: "Total paid",
    next: "Next try",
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
      ar: { title: "تم استلام الدفعة", intro: "شكرًا لكم. هذا إيصالكم:", open: "عرض الاشتراك" },
      en: {
        title: "Payment received",
        intro: "Thank you. Here is your receipt:",
        open: "See your subscription",
      },
    },
    rows: (language) => [
      [LABELS[language].number, receipt.receiptNumber],
      [LABELS[language].date, dayText(language, receipt.paidAt, receipt.timeZone)],
      [LABELS[language].plan, receipt.planNames[language]],
      [LABELS[language].with, receipt.paidWith],
      [LABELS[language].total, money(language, receipt.amountCents)],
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
