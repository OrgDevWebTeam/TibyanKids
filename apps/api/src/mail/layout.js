// The frame every email shares: plain tables and colours written on each part, because mail apps
// ignore most styles. No picture, script or tracking: nothing is loaded when the email is opened.
// The light colours of packages/ui/src/styles.css
const COLORS = Object.freeze({
  page: "#f5f2ff",
  card: "#ffffff",
  line: "#eeebf7",
  ink: "#1a1238",
  muted: "#5e5880",
  brand: "#5b2eff",
});

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text someone typed, such as a name or a topic, made safe to put inside an email. */
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (char) => ENTITIES[char]);

const FONT = "font-family:Tahoma,Arial,sans-serif";

export const heading = (text) =>
  `<h1 style="margin:0 0 8px;${FONT};font-size:20px;line-height:30px;color:${COLORS.ink}">${escapeHtml(text)}</h1>`;

export const paragraph = (text) =>
  `<p style="margin:0 0 12px;${FONT};font-size:15px;line-height:24px;color:${COLORS.muted}">${escapeHtml(text)}</p>`;

/** A code in large digits, left to right in both languages. */
export const codeBox = (code) =>
  `<p dir="ltr" style="margin:0;padding:16px;background:${COLORS.page};border-radius:12px;${FONT};font-size:34px;line-height:42px;font-weight:bold;letter-spacing:8px;text-align:center;color:${COLORS.brand}">${escapeHtml(code)}</p>`;

/** A short table of `[label, value]` rows. A name in the other script keeps its own direction. */
export const details = (rows) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:${COLORS.page};border-radius:12px">${rows
    .map(
      ([label, value]) =>
        `<tr><td valign="top" style="padding:8px 16px;${FONT};font-size:14px;line-height:22px;color:${COLORS.muted};white-space:nowrap">${escapeHtml(label)}</td><td width="100%" style="padding:8px 16px;${FONT};font-size:15px;line-height:22px;font-weight:bold;color:${COLORS.ink}"><bdi>${escapeHtml(value)}</bdi></td></tr>`,
    )
    .join("")}</table>`;

/** A link that looks like the app's main button. The address comes from our settings, never typed. */
export const button = (text, url) =>
  `<p style="margin:8px 0 0"><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 24px;background:${COLORS.brand};border-radius:12px;${FONT};font-size:15px;line-height:24px;font-weight:bold;color:#ffffff;text-decoration:none">${escapeHtml(text)}</a></p>`;

/** One part of an email in one language, "ar" or "en". */
export const section = (language, html) =>
  `<div lang="${language}" dir="${language === "ar" ? "rtl" : "ltr"}" style="padding:24px;text-align:${language === "ar" ? "right" : "left"}">${html}</div>`;

/**
 * The whole email. `preview` is the line a phone shows under the subject, also when it is locked, so
 * it must hold nothing private. The spaces after it keep the rest of the email out of that line.
 */
export function page({ title, preview, sections }) {
  const padding = "&#847;&zwnj;&nbsp;".repeat(100);
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escapeHtml(title)}</title>
</head>
<body style="margin:0;padding:0;background:${COLORS.page}">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}${padding}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${COLORS.page}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:${COLORS.card};border:1px solid ${COLORS.line};border-radius:16px">
<tr><td align="center" style="padding:20px 24px;border-bottom:1px solid ${COLORS.line};${FONT};font-size:20px;font-weight:bold;color:${COLORS.brand}">تبيان كيدز · Tibyan Kids</td></tr>
<tr><td>${sections.join(`\n<div style="border-top:1px solid ${COLORS.line}"></div>\n`)}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}
