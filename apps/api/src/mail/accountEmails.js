// What a person is told when their account is suspended, closed, opened again or deleted.
// The address is the account's own and was verified; no name, child or plan is in these emails.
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

const REASON = { ar: "السبب", en: "Reason" };
// "other" has no line: it would say nothing
const REASONS = {
  shared_login: {
    ar: "استخدم أشخاص من أماكن مختلفة هذا الحساب",
    en: "The account appears to have been shared or used by people in different locations",
  },
  security: { ar: "حماية الحساب", en: "To protect the security of the account" },
  broke_rules: { ar: "مخالفة شروط الاستخدام", en: "A breach of our Terms and Conditions" },
  left_the_team: {
    ar: "انتهاء العمل مع الفريق",
    en: "The account holder is no longer part of the team",
  },
  asked_by_owner: { ar: "بطلب من صاحب الحساب", en: "At the request of the account holder" },
};

const WORDS = {
  suspended: {
    tone: "soon",
    ar: {
      label: "موقوف مؤقتًا",
      title: "تم إيقاف حسابك مؤقتًا",
      body: "أوقفنا حسابك في تبيان كيدز مؤقتًا، ولا يمكن تسجيل الدخول إليه الآن. لم يُحذف أي شيء من بياناتك.",
      family: "لن تُخصم أي دفعة ما دام الحساب موقوفًا، ويبقى تقدّم الأطفال محفوظًا.",
    },
    en: {
      label: "Suspended",
      title: "Your account has been suspended",
      body: "We are writing to inform you that your Tibyan Kids account has been suspended. While it is suspended, it cannot be accessed, and all devices have been signed out. Your data has not been deleted.",
      family:
        "No subscription payments will be taken while the account is suspended, and your children's progress is kept. Sessions that are already booked are not cancelled automatically.",
    },
  },
  deactivated: {
    tone: "ended",
    ar: {
      label: "مغلق",
      title: "تم إغلاق حسابك",
      body: "أغلقنا حسابك في تبيان كيدز، ولا يمكن تسجيل الدخول إليه. لم يُحذف أي شيء من بياناتك.",
      family: "لن تُخصم أي دفعة ما دام الحساب مغلقًا، ويبقى تقدّم الأطفال محفوظًا.",
    },
    en: {
      label: "Closed",
      title: "Your account has been closed",
      body: "We are writing to inform you that your Tibyan Kids account has been closed. It can no longer be accessed, and all devices have been signed out. Your data has not been deleted.",
      family:
        "No subscription payments will be taken while the account is closed, and your children's progress is kept. Sessions that are already booked are not cancelled automatically.",
    },
  },
  reactivated: {
    tone: "success",
    ar: {
      label: "مفتوح",
      title: "حسابك مفتوح من جديد",
      body: "يمكنك تسجيل الدخول إلى تبيان كيدز كما كنت من قبل. كل بياناتك في مكانها.",
      action: "تسجيل الدخول",
    },
    en: {
      label: "Reactivated",
      title: "Your account has been reactivated",
      body: "We are pleased to confirm that your Tibyan Kids account has been reactivated. You can log in again with your usual details, and your data is as you left it.",
      action: "Log in",
    },
  },
  deleted: {
    tone: "ended",
    ar: {
      label: "محذوف",
      title: "تم حذف حسابك",
      body: "حذفنا حسابك في تبيان كيدز وبيانات عائلتك وأطفالك كما طلبت. لا يمكن التراجع عن ذلك، ولن تُخصم أي دفعة أخرى.",
    },
    en: {
      label: "Deleted",
      title: "Your account has been deleted",
      body: "As you requested, we have permanently deleted your Tibyan Kids account, together with your family's and children's data. This cannot be undone, and no further payments will be taken. We may keep limited records that the law requires or allows, as our Terms and Conditions explain. Thank you for the time your family spent with us.",
    },
  },
  // Deleted by an admin, not by the person
  removed: {
    tone: "ended",
    ar: {
      label: "محذوف",
      title: "تم حذف حسابك",
      body: "حذفنا حسابك في تبيان كيدز وبياناتك الشخصية نهائيًا. لا يمكن التراجع عن ذلك، ولا يمكن تسجيل الدخول إلى الحساب.",
      family: "حُذفت أيضًا بيانات عائلتك وأطفالك، ولن تُخصم أي دفعة أخرى.",
    },
    en: {
      label: "Deleted",
      title: "Your account has been deleted",
      body: "We are writing to inform you that your Tibyan Kids account and your personal data have been permanently deleted. The account can no longer be accessed, and this cannot be undone. We may keep limited records that the law requires or allows, as our Terms and Conditions explain.",
      family:
        "Your family's and children's data has been deleted with it, your subscription has ended, and no further payments will be taken.",
    },
  },
};

export const ACCOUNT_NOTICES = Object.freeze(Object.keys(WORDS));

const CONTACT = {
  ar: (email) =>
    email
      ? `إذا كان لديك سؤال أو رأيت أن هذا خطأ، فراسلنا على ${email}.`
      : "إذا رأيت أن هذا خطأ، فتواصل مع فريق تبيان كيدز.",
  en: (email) =>
    email
      ? `If you have any questions, or believe this was done in error and would like us to review it, please write to us at ${email}.`
      : "If you have any questions, or believe this was done in error and would like us to review it, please contact the Tibyan Kids team.",
};

/**
 * `kind` is one of ACCOUNT_NOTICES and `reason` one of the admin's, or null. `parent`: the account
 * has a family. `supportEmail` is the platform's, or null. `url(language)` is the sign-in page.
 */
export function accountStatusEmail({ kind, reason = null, parent, supportEmail, url }) {
  const { tone, ...words } = WORDS[kind];
  const why = REASONS[reason];
  const linesOf = (language) => {
    const { body, family } = words[language];
    return [body, ...(parent && family ? [family] : [])];
  };
  const part = (language) => {
    const { label, title, action } = words[language];
    return section(
      language,
      badge(label, tone) +
        heading(title) +
        paragraph(greeting(language, parent ? "parent" : "anyone")) +
        linesOf(language).map(paragraph).join("") +
        (why ? details([[REASON[language], why[language]]]) : "") +
        paragraph(CONTACT[language](supportEmail)) +
        (action ? button(action, url(language)) : "") +
        signOff(language),
    );
  };
  const plain = (language) => {
    const { title, action } = words[language];
    return [
      title,
      greeting(language, parent ? "parent" : "anyone"),
      ...linesOf(language),
      ...(why ? [`${REASON[language]}: ${why[language]}`] : []),
      CONTACT[language](supportEmail),
      ...(action ? [`${action}: ${url(language)}`] : []),
    ].join("\n\n");
  };
  const subject = inMail({ ar: words.ar.title, en: words.en.title });
  return {
    subject,
    html: page({
      title: subject,
      // The subject says it already; a locked phone shows no reason
      preview: inMail({ ar: "تبيان كيدز", en: "Tibyan Kids" }),
      sections: MAIL_LANGUAGES.map(part),
    }),
    text: inText(plain),
  };
}
