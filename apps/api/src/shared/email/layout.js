// The frame every email shares: plain tables and colours written on each part, because mail apps
// ignore most styles. The only picture is the logo, which is inside the email (logo.js). No script or
// tracking: nothing is loaded when the email is opened.

import { settings } from "../settings/platformSettings.js";
import { LOGO_SRC } from "./logo.js";

/**
 * The languages every email is written in, in this order. English only for now. The Arabic words are
 * still next to the English ones: ["ar", "en"] sends both again.
 */
export const MAIL_LANGUAGES = Object.freeze(["en"]);

/** One line in the languages of the emails: a subject, or what a phone shows under it. */
export const inMail = (words) => MAIL_LANGUAGES.map((language) => words[language]).join(" · ");

// Every email opens and closes like a letter. No name: the address can be read by someone else.
const OFFER_FOOTER = {
  ar: "وصلتك هذه الرسالة لأن لديك حسابًا في تبيان كيدز.",
  en: "You are receiving this offer because you have a Tibyan Kids account.",
};

const GREETINGS = {
  parent: { ar: "السيد/السيدة ولي الأمر،", en: "Dear Parent or Guardian," },
  teacher: { ar: "حضرة المعلّم/المعلّمة،", en: "Dear Teacher," },
  anyone: { ar: "مرحبًا،", en: "Hello," },
};
const SIGN_OFF = {
  ar: ["مع أطيب التحيات،", "فريق تبيان كيدز"],
  en: ["Kind regards,", "The Tibyan Kids Team"],
};
const TERMS = {
  ar: "الشروط والأحكام وسياسة الخصوصية",
  en: "Terms and Conditions and Privacy Policy",
};
const HELP = { ar: "للمساعدة:", en: "For assistance, contact" };

/** The first line, for a "parent", a "teacher" or "anyone". */
export const greeting = (language, reader) => GREETINGS[reader][language];

const termsUrl = (language) => new URL(`/${language}/terms`, settings.siteAddress).href;

/** The text for mail apps that show no HTML. `plain(language)` is one language's part. */
export const inText = (plain, { terms = true } = {}) =>
  `${MAIL_LANGUAGES.map((language) =>
    [
      plain(language),
      "",
      ...SIGN_OFF[language],
      "",
      ...(settings.supportEmail ? [`${HELP[language]} ${settings.supportEmail}`] : []),
      ...(terms ? [`${TERMS[language]}: ${termsUrl(language)}`] : []),
    ].join("\n"),
  ).join("\n\n----------\n\n")}\n`;

// The light colours of packages/ui/src/styles.css
const COLORS = Object.freeze({
  page: "#f5f2ff",
  card: "#ffffff",
  line: "#eeebf7",
  ink: "#1a1238",
  muted: "#5e5880",
  brand: "#5b2eff",
  // The darker edge under a button, as in the app
  edge: "#4520d6",
  // Behind the light logo. Mail apps without gradients show the first one alone
  header: "#2a1f5c",
  headerEnd: "#4520d6",
  // The two dots of the logo
  accent: "#ff7a59",
});

// What an email is about, at a glance: the small label above its title
const TONES = Object.freeze({
  info: { ink: "#4a1fe0", back: "#ebe5ff" },
  success: { ink: "#12613f", back: "#d9f5e7" },
  soon: { ink: "#6b4700", back: "#fff1d0" },
  ended: { ink: "#a1231b", back: "#fde7e5" },
});

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text someone typed, such as a name or a topic, made safe to put inside an email. */
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

const FONT = "font-family:Tahoma,Arial,sans-serif";
const LINE_ABOVE = `border-top:1px solid ${COLORS.line};`;

const FOOTER = {
  ar: "هذه رسالة تلقائية من تبيان كيدز بخصوص حسابك، والردود عليها لا تُقرأ.",
  en: "This is an automated message about your Tibyan Kids account. Replies to this address are not monitored.",
};

const NEWS_FOOTER = {
  ar: "وصلتك هذه الرسالة لأنك فعّلت أخبار المنتج في إعداداتك.",
  en: "You are receiving this email because you turned on product news in your Tibyan Kids settings.",
};

export const heading = (text) =>
  `<h1 style="margin:0 0 8px;${FONT};font-size:22px;line-height:32px;color:${COLORS.ink}">${escapeHtml(text)}</h1>`;

/** A small coloured label, such as "Confirmed". `tone` is info, success, soon or ended. */
export const badge = (text, tone) =>
  `<p style="margin:0 0 12px"><span style="display:inline-block;padding:4px 12px;background:${TONES[tone].back};border-radius:999px;${FONT};font-size:13px;line-height:20px;font-weight:bold;color:${TONES[tone].ink}">${escapeHtml(text)}</span></p>`;

export const paragraph = (text) =>
  `<p style="margin:0 0 12px;${FONT};font-size:15px;line-height:24px;color:${COLORS.muted}">${escapeHtml(text)}</p>`;

/** A code in large digits, left to right in both languages. */
export const codeBox = (code) =>
  `<p dir="ltr" style="margin:0;padding:16px;background:${COLORS.page};border-radius:12px;${FONT};font-size:34px;line-height:42px;font-weight:bold;letter-spacing:8px;text-align:center;color:${COLORS.brand}">${escapeHtml(code)}</p>`;

/** A short table of `[label, value]` rows. A name in the other script keeps its own direction. */
export const details = (rows) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 16px;background:${COLORS.page};border-radius:12px">${rows
    .map(
      ([label, value], index) =>
        `<tr><td valign="top" style="padding:10px 16px;${index ? LINE_ABOVE : ""}${FONT};font-size:14px;line-height:22px;color:${COLORS.muted};white-space:nowrap">${escapeHtml(label)}</td><td width="100%" style="padding:10px 16px;${index ? LINE_ABOVE : ""}${FONT};font-size:15px;line-height:22px;font-weight:bold;color:${COLORS.ink}"><bdi>${escapeHtml(value)}</bdi></td></tr>`,
    )
    .join("")}</table>`;

/** A link that looks like the app's main button. Only product news has an address someone typed: https. */
export const button = (text, url) =>
  `<table role="presentation" align="center" cellpadding="0" cellspacing="0" style="margin:24px auto 8px"><tr><td align="center" bgcolor="${COLORS.brand}" style="background:${COLORS.brand};border-bottom:4px solid ${COLORS.edge};border-radius:20px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 36px 12px;${FONT};font-size:16px;line-height:24px;font-weight:bold;color:#ffffff;text-decoration:none">${escapeHtml(text)}</a></td></tr></table>`;

/** The end of a letter from the team. */
export const signOff = (language) =>
  `<p style="margin:24px 0 0;${FONT};font-size:15px;line-height:24px;color:${COLORS.muted}">${SIGN_OFF[language].join("<br>")}</p>`;

/** One part of an email in one language, "ar" or "en". */
export const section = (language, html) =>
  `<div lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}" style="padding:32px 28px;text-align:${language === "ar" ? "right" : "left"}">${html}</div>`;

/**
 * The whole email. `preview` is the line a phone shows under the subject, also when it is locked, so
 * it must hold nothing private. The spaces after it keep the rest of the email out of that line.
 * `terms`: false for an email with a code, which has no link that is not needed: people learn not to
 * trust one that asks them to press something.
 * `stop` is for product news and offers: the link that stops them, as `{ label, url(language), offer }`.
 */
export function page({ title, preview, sections, stop = null, terms = true }) {
  const why = !stop ? FOOTER : stop.offer ? OFFER_FOOTER : NEWS_FOOTER;
  const stopLink = (language) =>
    stop
      ? ` <a href="${escapeHtml(stop.url(language))}" style="color:${COLORS.brand}">${escapeHtml(stop.label[language])}</a>`
      : "";
  const help = (language) =>
    settings.supportEmail ? ` ${HELP[language]} ${escapeHtml(settings.supportEmail)}.` : "";
  const termsLink = (language) =>
    terms
      ? `<br><a href="${escapeHtml(termsUrl(language))}" style="color:${COLORS.brand}">${TERMS[language]}</a>`
      : "";
  const footer = MAIL_LANGUAGES.map(
    (language) =>
      `<p lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}" style="margin:0 0 4px;${FONT};font-size:12px;line-height:20px;color:${COLORS.muted}">${why[language]}${stopLink(language)}${help(language)}${termsLink(language)}</p>`,
  ).join("");
  const padding = "&#847;&zwnj;&nbsp;".repeat(100);
  return `<!doctype html>
<html ${MAIL_LANGUAGES[0] === "ar" ? 'lang="ar" dir="rtl"' : 'lang="en" dir="ltr"'}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.page}">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}${padding}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${COLORS.card};border:1px solid ${COLORS.line};border-radius:24px;border-collapse:separate;overflow:hidden">
<tr><td align="center" bgcolor="${COLORS.header}" style="padding:32px 24px 28px;background-color:${COLORS.header};background-image:linear-gradient(135deg,${COLORS.header},${COLORS.headerEnd});border-bottom:4px solid ${COLORS.accent};border-radius:23px 23px 0 0"><img src="${LOGO_SRC}" width="220" alt="${inMail({ ar: "تبيان كيدز", en: "Tibyan Kids" })}" style="display:block;width:220px;max-width:100%;height:auto;border:0;${FONT};font-size:24px;line-height:42px;font-weight:bold;text-align:center;color:#ffffff"></td></tr>
<tr><td>${sections.join(`\n<div style="border-top:1px solid ${COLORS.line}"></div>\n`)}</td></tr>
</table>
<div style="max-width:520px;padding:16px 12px 0;text-align:center">${footer}</div>
</td></tr>
</table>
</body>
</html>`;
}
