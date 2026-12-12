import { type Locale } from "@/i18n/config";
import { type Experience } from "@/lib/api/teacher-profile";

// How the teacher profile reads (FE-08): country and language codes as names in the interface
// language (the browser's own names, no list of our own), and an experience's months.

function displayName(locale: Locale, type: "region" | "language", code: string): string {
  try {
    return new Intl.DisplayNames([locale], { type }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** "JO" → "Jordan" / "الأردن". */
export function countryName(locale: Locale, code: string): string {
  return displayName(locale, "region", code.toUpperCase());
}

/** "ar" → "Arabic" / "العربية". */
export function languageName(locale: Locale, code: string): string {
  return displayName(locale, "language", code.toLowerCase());
}

/** The city and the country, the ones given: "Amman, Jordan". */
export function placeText(locale: Locale, city: string, country: string | null): string {
  const parts = [city.trim(), country ? countryName(locale, country) : ""].filter(Boolean);
  return parts.join(locale === "ar" ? "، " : ", ");
}

/** "2020-09" → "Sep 2020" / "سبتمبر 2020", in the Gregorian calendar and Western digits. */
export function monthText(locale: Locale, month: string): string {
  const [year, number] = month.split("-").map(Number);
  if (!year || !number) return month;
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-u-ca-gregory-nu-latn" : "en", {
    month: locale === "ar" ? "long" : "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, number - 1, 1)));
}

/** "Sep 2020 – Present", or "Sep 2018 – Jun 2020". */
export function experienceDates(locale: Locale, item: Experience, present: string): string {
  const end = item.current || !item.to ? present : monthText(locale, item.to);
  return `${monthText(locale, item.from)} – ${end}`;
}
