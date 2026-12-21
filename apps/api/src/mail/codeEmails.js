// The emails that carry a code: verify an email address, set a new password (FR-AUTH-001/002) and
// change the email. And the notice to the old address after that change.
// Both languages in one email: the API does not know the language at sign-up.
// Nothing the person typed is in them, not even their name: anyone can sign up with someone else's
// address, and would choose the words that person gets from us.
import { button, codeBox, heading, page, paragraph, section } from "./layout.js";
import { hoursText, minutesText } from "./words.js";

const NEVER_SHARE = {
  ar: "لا تشارك هذا الرمز مع أحد. فريق تبيان لن يطلبه منك أبدًا.",
  en: "Do not share this code with anyone. The Tibyan team will never ask you for it.",
};

// `url(language)` and the words' `action`, together, add a button to the page that takes the code
function codeEmail({ code, minutes, hours, subject, ar, en, share = NEVER_SHARE, url }) {
  const time = (language) => (hours ? hoursText(language, hours) : minutesText(language, minutes));
  const lasts = {
    ar: `يعمل هذا الرمز لمدة ${time("ar")}، ومرة واحدة فقط.`,
    en: `This code works for ${time("en")}, and only once.`,
  };
  const part = (language, words) =>
    section(
      language,
      heading(words.title) +
        paragraph(words.intro) +
        codeBox(code) +
        (url ? button(words.action, url(language)) : "") +
        `<div style="height:16px"></div>` +
        paragraph(lasts[language]) +
        paragraph(share[language]) +
        paragraph(words.notYou),
    );
  const plain = (language, words) =>
    [
      words.title,
      words.intro,
      "",
      code,
      "",
      ...(url ? [`${words.action}: ${url(language)}`, ""] : []),
      lasts[language],
      share[language],
      words.notYou,
    ].join("\n");

  return {
    subject,
    html: page({
      title: subject,
      // A locked phone can show this line, so the code is not in it
      preview: `${ar.preview} · ${en.preview}`,
      sections: [part("ar", ar), part("en", en)],
    }),
    // For mail apps that show no HTML
    text: `${plain("ar", ar)}\n\n----------\n\n${plain("en", en)}\n`,
  };
}

export const verificationEmail = ({ code, minutes }) =>
  codeEmail({
    code,
    minutes,
    subject: "تأكيد بريدك الإلكتروني · Verify your email",
    ar: {
      title: "تأكيد بريدك الإلكتروني",
      intro: "أدخل هذا الرمز في تبيان كيدز لتأكيد بريدك الإلكتروني:",
      notYou: "إذا لم تنشئ حسابًا في تبيان كيدز، فتجاهل هذه الرسالة.",
      preview: "رمز التحقّق من تبيان كيدز",
    },
    en: {
      title: "Verify your email",
      intro: "Enter this code in Tibyan Kids to verify your email address:",
      notYou: "If you did not create a Tibyan Kids account, ignore this email.",
      preview: "Your Tibyan Kids verification code",
    },
  });

export const passwordResetEmail = ({ code, minutes }) =>
  codeEmail({
    code,
    minutes,
    subject: "تعيين كلمة مرور جديدة · Set a new password",
    ar: {
      title: "تعيين كلمة مرور جديدة",
      intro: "أدخل هذا الرمز في تبيان كيدز لتعيين كلمة مرور جديدة:",
      notYou: "إذا لم تطلب ذلك، فتجاهل هذه الرسالة. كلمة مرورك لم تتغير.",
      preview: "طلب تغيير كلمة المرور",
    },
    en: {
      title: "Set a new password",
      intro: "Enter this code in Tibyan Kids to set a new password:",
      notYou: "If you did not ask for this, ignore this email. Your password has not changed.",
      preview: "A request to change your password",
    },
  });

const STAFF_ROLES = {
  teacher: { ar: "معلّم", en: "Teacher" },
  content_admin: { ar: "مسؤول محتوى", en: "Content Admin" },
  reviewer: { ar: "مسؤول المراجعة", en: "Review Admin" },
};

/** The first email of a teacher or a staff member, whose account an admin made. */
export const staffInviteEmail = ({ code, hours, role, url }) =>
  codeEmail({
    code,
    hours,
    url,
    subject: "مرحبًا بك في فريق تبيان كيدز · Welcome to the Tibyan Kids team",
    ar: {
      title: "مرحبًا بك في فريق تبيان كيدز",
      intro: `أُنشئ لك حساب في تبيان كيدز بدور: ${STAFF_ROLES[role].ar}. افتح الصفحة التالية، وأدخل هذا الرمز، ثم اختر كلمة مرورك:`,
      action: "إعداد حسابك",
      notYou: "إذا لم تكن تتوقع هذه الدعوة، فتجاهل هذه الرسالة.",
      preview: "حسابك جاهز للإعداد",
    },
    en: {
      title: "Welcome to the Tibyan Kids team",
      intro: `An account was created for you on Tibyan Kids. Your role: ${STAFF_ROLES[role].en}. Open the page below, enter this code and choose your password:`,
      action: "Set up your account",
      notYou: "If you were not expecting this invitation, ignore this email.",
      preview: "Your account is ready to set up",
    },
  });

// The one code that is read aloud, so its email says when that is right. It opens nothing by itself:
// it only proves that this mailbox belongs to the person on the call.
export const recoveryEmail = ({ code, minutes }) =>
  codeEmail({
    code,
    minutes,
    subject: "تأكيد البريد الجديد لحسابك · Confirm the new email for your account",
    share: {
      ar: "اقرأ هذا الرمز فقط لموظف دعم تبيان كيدز إذا كنت تتواصل معه الآن لاستعادة حسابك. لن نطلب منك كلمة المرور أبدًا.",
      en: "Read this code only to the Tibyan Kids support person you are talking to now about recovering your account. We never ask for your password.",
    },
    ar: {
      title: "تأكيد البريد الجديد",
      intro: "طُلب استخدام هذا البريد لتسجيل الدخول إلى حساب في تبيان كيدز. رمز التأكيد:",
      notYou: "إذا لم تطلب استعادة حسابك، فتجاهل هذه الرسالة ولا تشارك الرمز.",
      preview: "طلب استعادة حساب",
    },
    en: {
      title: "Confirm your new email",
      intro: "Someone asked to use this address to sign in to a Tibyan Kids account. The code is:",
      notYou:
        "If you did not ask to recover an account, ignore this email and do not share the code.",
      preview: "An account recovery request",
    },
  });

export const emailChangeEmail = ({ code, minutes }) =>
  codeEmail({
    code,
    minutes,
    subject: "تأكيد بريدك الإلكتروني الجديد · Confirm your new email",
    ar: {
      title: "تأكيد بريدك الإلكتروني الجديد",
      intro: "أدخل هذا الرمز في تبيان كيدز لاستخدام هذا البريد في حسابك:",
      notYou: "إذا لم تطلب ذلك، فتجاهل هذه الرسالة. لن يتغير شيء.",
      preview: "رمز تغيير البريد الإلكتروني",
    },
    en: {
      title: "Confirm your new email",
      intro: "Enter this code in Tibyan Kids to use this email for your account:",
      notYou: "If you did not ask for this, ignore this email. Nothing will change.",
      preview: "Your code to change your email",
    },
  });

// The new address is not in it: whoever reads the old mailbox may not be the parent any more
export function emailChangedEmail() {
  const subject = "تم تغيير بريد حسابك · Your account email was changed";
  const ar = {
    title: "تم تغيير بريد حسابك",
    body: "لم يعد هذا البريد مرتبطًا بحسابك في تبيان كيدز. سجّل الدخول من الآن بالبريد الجديد.",
    notYou: "إذا لم تغيّره بنفسك، فتواصل مع فريق تبيان كيدز فورًا.",
  };
  const en = {
    title: "Your account email was changed",
    body: "This address no longer belongs to your Tibyan Kids account. Log in with the new one from now on.",
    notYou: "If you did not change it, contact the Tibyan Kids team right away.",
  };
  const part = (language, words) =>
    section(language, heading(words.title) + paragraph(words.body) + paragraph(words.notYou));
  const plain = (words) => [words.title, words.body, words.notYou].join("\n");
  return {
    subject,
    html: page({
      title: subject,
      preview: `${ar.title} · ${en.title}`,
      sections: [part("ar", ar), part("en", en)],
    }),
    text: `${plain(ar)}\n\n----------\n\n${plain(en)}\n`,
  };
}
