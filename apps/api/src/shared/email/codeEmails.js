// The emails that carry a code: verify an email address, set a new password (FR-AUTH-001/002) and
// change the email. And the notice to the old address after that change.
// In MAIL_LANGUAGES. The API does not know a person's own language at sign-up.
// Nothing the person typed is in them, not even their name: anyone can sign up with someone else's
// address, and would choose the words that person gets from us.
import {
  button,
  codeBox,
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
import { hoursText, minutesText } from "./words.js";

const NEVER_SHARE = {
  ar: "لا تشارك هذا الرمز مع أحد. فريق تبيان لن يطلبه منك أبدًا.",
  en: "For your security, do not share this code with anyone. The Tibyan Kids team will never ask you for it.",
};

// `url(language)` and the words' `action`, together, add a button to the page that takes the code
function codeEmail({ code, minutes, hours, subject, url, ...words }) {
  const time = (language) => (hours ? hoursText(language, hours) : minutesText(language, minutes));
  const lasts = {
    ar: `يعمل هذا الرمز لمدة ${time("ar")}، ومرة واحدة فقط.`,
    en: `This code is valid for ${time("en")} and can be used only once.`,
  };
  const part = (language) => {
    const { title, intro, action, notYou } = words[language];
    return section(
      language,
      heading(title) +
        paragraph(greeting(language, "anyone")) +
        paragraph(intro) +
        codeBox(code) +
        (url ? button(action, url(language)) : "") +
        `<div style="height:16px"></div>` +
        paragraph(lasts[language]) +
        paragraph(NEVER_SHARE[language]) +
        paragraph(notYou) +
        signOff(language),
    );
  };
  const plain = (language) => {
    const { title, intro, action, notYou } = words[language];
    return [
      title,
      "",
      greeting(language, "anyone"),
      "",
      intro,
      "",
      code,
      "",
      ...(url ? [`${action}: ${url(language)}`, ""] : []),
      lasts[language],
      "",
      NEVER_SHARE[language],
      "",
      notYou,
    ].join("\n");
  };

  return {
    subject,
    html: page({
      terms: false,
      title: subject,
      // A locked phone can show this line, so the code is not in it
      preview: MAIL_LANGUAGES.map((language) => words[language].preview).join(" · "),
      sections: MAIL_LANGUAGES.map(part),
    }),
    // For mail apps that show no HTML
    text: inText(plain, { terms: false }),
  };
}

/** The code that verifies a new account. */
export const verificationEmail = ({ code, minutes }) =>
  codeEmail({
    code,
    minutes,
    subject: inMail({ ar: "تأكيد بريدك الإلكتروني", en: "Verify your email address" }),
    ar: {
      title: "تأكيد بريدك الإلكتروني",
      intro: "أدخل هذا الرمز في تبيان كيدز لتأكيد بريدك الإلكتروني:",
      notYou: "إذا لم تنشئ حسابًا في تبيان كيدز، فتجاهل هذه الرسالة.",
      preview: "رمز التحقّق من تبيان كيدز",
    },
    en: {
      title: "Verify your email address",
      intro:
        "Thank you for creating a Tibyan Kids account. To complete your registration, please enter this verification code:",
      notYou: "If you did not create a Tibyan Kids account, please disregard this email.",
      preview: "Your Tibyan Kids verification code",
    },
  });

/** The code for a new password. */
export const passwordResetEmail = ({ code, minutes }) =>
  codeEmail({
    code,
    minutes,
    subject: inMail({ ar: "تعيين كلمة مرور جديدة", en: "Reset your password" }),
    ar: {
      title: "تعيين كلمة مرور جديدة",
      intro: "أدخل هذا الرمز في تبيان كيدز لتعيين كلمة مرور جديدة:",
      notYou: "إذا لم تطلب ذلك، فتجاهل هذه الرسالة. لم تتغير كلمة مرورك.",
      preview: "طلب لتغيير كلمة المرور",
    },
    en: {
      title: "Reset your password",
      intro:
        "We received a request to reset the password for your Tibyan Kids account. To continue, please enter this code:",
      notYou:
        "If you did not make this request, please disregard this email. Your password has not been changed.",
      preview: "A request to change your password",
    },
  });

/** An admin's sign-in, or (`check`) the test before a platform admin turns this step on. */
export const adminCodeEmail = ({ code, minutes, check }) =>
  codeEmail({
    code,
    minutes,
    subject: inMail({ ar: "رمز تسجيل الدخول", en: "Your sign-in code" }),
    ar: {
      title: "رمز تسجيل الدخول",
      intro: check
        ? "أدخل هذا الرمز في الإعدادات لتأكيد وصول رموز تسجيل الدخول إليك:"
        : "أُدخلت كلمة المرور الصحيحة لحسابك الإداري في تبيان كيدز. أدخل هذا الرمز لإكمال تسجيل الدخول:",
      notYou:
        "إذا لم تكن أنت من يسجّل الدخول، فهناك من يعرف كلمة مرورك. غيّرها فورًا وأبلغ مسؤول المنصة.",
      preview: "رمز لإكمال تسجيل الدخول",
    },
    en: {
      title: "Your sign-in code",
      intro: check
        ? "Please enter this code in Settings to confirm that sign-in codes reach you:"
        : "The correct password was entered for your Tibyan Kids administrator account. To finish signing in, please enter this code:",
      notYou:
        "If this was not you, someone else may know your password. Please change it immediately and inform your platform administrator.",
      preview: "A code to finish signing in",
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
    subject: inMail({ ar: "مرحبًا بك في فريق تبيان كيدز", en: "Welcome to the Tibyan Kids team" }),
    ar: {
      title: "مرحبًا بك في فريق تبيان كيدز",
      intro: `أُنشئ لك حساب في تبيان كيدز بدور: ${STAFF_ROLES[role].ar}. افتح الصفحة التالية، وأدخل هذا الرمز، ثم اختر كلمة مرورك:`,
      action: "إعداد حسابك",
      notYou: "إذا لم تكن تتوقع هذه الدعوة، فتجاهل هذه الرسالة.",
      preview: "حسابك جاهز للإعداد",
    },
    en: {
      title: "Welcome to the Tibyan Kids team",
      intro: `We are pleased to welcome you to Tibyan Kids. An account has been created for you with the following role: ${STAFF_ROLES[role].en}. To activate it, please open the page below, enter this code and choose a password:`,
      action: "Set up your account",
      notYou: "If you were not expecting this invitation, please disregard this email.",
      preview: "Your account is ready to set up",
    },
  });

// After an admin recovered the account. The code opens it, so nobody may ask the parent for it.
export const accountRecoveredEmail = ({ code, minutes, url }) =>
  codeEmail({
    code,
    minutes,
    url,
    subject: inMail({ ar: "تمت استعادة حسابك", en: "Your account has been recovered" }),
    ar: {
      title: "تمت استعادة حسابك",
      intro:
        "أصبح هذا البريد هو بريد تسجيل الدخول إلى حسابك في تبيان كيدز. افتح الصفحة التالية، وأدخل هذا الرمز، ثم اختر كلمة مرور جديدة:",
      action: "الدخول إلى حسابك",
      notYou: "إذا لم تطلب استعادة حسابك، فتواصل مع فريق تبيان كيدز فورًا.",
      preview: "اختر كلمة مرور جديدة للدخول",
    },
    en: {
      title: "Your account has been recovered",
      intro:
        "Your Tibyan Kids account has been recovered, and this is now its email address. To regain access, please open the page below, enter this code and choose a new password:",
      action: "Open your account",
      notYou:
        "If you did not request this recovery, please contact the Tibyan Kids team immediately.",
      preview: "Choose a new password to get in",
    },
  });

/** The code that confirms a new email address. */
export const emailChangeEmail = ({ code, minutes }) =>
  codeEmail({
    code,
    minutes,
    subject: inMail({ ar: "تأكيد بريدك الإلكتروني الجديد", en: "Confirm your new email address" }),
    ar: {
      title: "تأكيد بريدك الإلكتروني الجديد",
      intro: "أدخل هذا الرمز في تبيان كيدز لاستخدام هذا البريد في حسابك:",
      notYou: "إذا لم تطلب ذلك، فتجاهل هذه الرسالة. لن يتغير شيء.",
      preview: "رمز تغيير البريد الإلكتروني",
    },
    en: {
      title: "Confirm your new email address",
      intro:
        "We received a request to use this email address for a Tibyan Kids account. To confirm the change, please enter this code:",
      notYou:
        "If you did not make this request, please disregard this email. No changes will be made.",
      preview: "Your code to change your email",
    },
  });

// The new address is not in it: whoever reads the old mailbox may not be the parent any more
export function emailChangedEmail() {
  const ar = {
    title: "تم تغيير بريد حسابك",
    body: "لم يعد هذا البريد مرتبطًا بحسابك في تبيان كيدز. سجّل الدخول من الآن بالبريد الجديد.",
    notYou: "إذا لم تغيّره بنفسك، فتواصل مع فريق تبيان كيدز فورًا.",
  };
  const en = {
    title: "Your email address has been changed",
    body: "The email address of your Tibyan Kids account has been changed, and this address is no longer linked to it. Please use the new address to log in from now on.",
    notYou: "If you did not make this change, please contact the Tibyan Kids team immediately.",
  };
  const words = { ar, en };
  const subject = inMail({ ar: ar.title, en: en.title });
  const part = (language) => {
    const { title, body, notYou } = words[language];
    return section(
      language,
      heading(title) +
        paragraph(greeting(language, "anyone")) +
        paragraph(body) +
        paragraph(notYou) +
        signOff(language),
    );
  };
  const plain = (language) => {
    const { title, body, notYou } = words[language];
    return [title, "", greeting(language, "anyone"), "", body, "", notYou].join("\n");
  };
  return {
    subject,
    html: page({
      terms: false,
      title: subject,
      preview: subject,
      sections: MAIL_LANGUAGES.map(part),
    }),
    text: inText(plain, { terms: false }),
  };
}
