// Dates, times and counts as written in emails. Digits are 0-9 in Arabic too, as in the app.
const LOCALES = { ar: "ar-u-nu-latn", en: "en" };

/** "30 دقيقة" or "30 minutes". Arabic counts 3 to 10 with the plural, 11 and more with the singular. */
export const minutesText = (language, count) =>
  language === "ar" ? `${count} ${count <= 10 ? "دقائق" : "دقيقة"}` : `${count} minutes`;

/** "24 ساعة" or "24 hours", with the same Arabic rule. */
export const hoursText = (language, count) =>
  language === "ar" ? `${count} ${count <= 10 ? "ساعات" : "ساعة"}` : `${count} hours`;

/** Writes dates in this language and time zone. */
const format = (language, timeZone, options) =>
  new Intl.DateTimeFormat(LOCALES[language], { timeZone, ...options });

/** "Wednesday, December 16, 2026" */
export const dayText = (language, date, timeZone) =>
  format(language, timeZone, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);

/** "Every Wednesday", for a weekly session as a whole. */
export function weeklyText(language, date, timeZone) {
  const weekday = format(language, timeZone, { weekday: "long" }).format(date);
  return language === "ar" ? `أسبوعيًا، ${weekday}` : `Every ${weekday}`;
}

/** "4:00 PM (Jordan Time)": the zone is named, because a family can live in another one. */
export function timeText(language, date, timeZone, more = {}) {
  const time = format(language, timeZone, {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    ...more,
  });
  const zone = format(language, timeZone, { timeZoneName: "longGeneric" })
    .formatToParts(date)
    .find((part) => part.type === "timeZoneName").value;
  return `${time.format(date)} (${zone})`;
}
