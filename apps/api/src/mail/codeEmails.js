// The emails that carry a code: verify an email address, and set a new password (FR-AUTH-001/002).
// Both languages in one email: the API does not know the language at sign-up.
// Nothing the person typed is in them, not even their name: anyone can sign up with someone else's
// address, and would choose the words that person gets from us.
import { codeBox, heading, page, paragraph, section } from "./layout.js";
import { minutesText } from "./words.js";

const NEVER_SHARE = {
  ar: "لا تشارك هذا الرمز مع أحد. فريق تبيان لن يطلبه منك أبدًا.",
  en: "Do not share this code with anyone. The Tibyan team will never ask you for it.",
};

function codeEmail({ code, minutes, subject, ar, en, share = NEVER_SHARE }) {
  const lasts = {
    ar: `يعمل هذا الرمز لمدة ${minutesText("ar", minutes)}، ومرة واحدة فقط.`,
    en: `This code works for ${minutesText("en", minutes)}, and only once.`,
  };
  const part = (language, words) =>
    section(
      language,
      heading(words.title) +
        paragraph(words.intro) +
        codeBox(code) +
        `<div style="height:16px"></div>` +
        paragraph(lasts[language]) +
        paragraph(share[language]) +
        paragraph(words.notYou),
    );
  const plain = (language, words) =>
    [words.title, words.intro, "", code, "", lasts[language], share[language], words.notYou].join(
      "\n",
    );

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
