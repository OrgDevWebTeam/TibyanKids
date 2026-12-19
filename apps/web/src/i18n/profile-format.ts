import { type Locale } from "@/i18n/config";
import { type AgeBand, type Experience, type Honorific } from "@/lib/api/teacher-profile";

// How the teacher profile reads (FE-08): a country code as its name in the interface language
// (the browser's own names, no list of our own), and an experience's months.

/** "JO" → "Jordan" / "الأردن". */
export function countryName(locale: Locale, code: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** "Amman, Jordan"; only the city or only the country when the other is missing; "" for none. */
export function placeText(locale: Locale, city: string, country: string | null): string {
  const parts = [city, country ? countryName(locale, country) : ""].filter(Boolean);
  return parts.join(locale === "ar" ? "، " : ", ");
}

/** Age bands as the design writes them, next ones joined: "6–11", or "6–8, 12–14" with a gap. */
export function ageRange(bands: readonly AgeBand[]): string {
  const runs: [number, number][] = [];
  for (const [from = 0, to = 0] of bands
    .map((band) => band.split("-").map(Number))
    .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0))) {
    const last = runs.at(-1);
    if (last && from === last[1] + 1) last[1] = to;
    else runs.push([from, to]);
  }
  return runs.map(([from, to]) => `${from}–${to}`).join(", ");
}

// A name that already has its title keeps it once
const TITLED = /^(ustadha?|أستاذة?|الأستاذة?)\s/iu;

/** "Ustadha Mariam Saleh", in the page's language; the name alone without a title. */
export function titledName(
  forms: Record<Honorific, string>,
  honorific: Honorific | null | undefined,
  name: string,
): string {
  return honorific && !TITLED.test(name) ? forms[honorific].replace("{name}", () => name) : name;
}

/** How many whole years and months a post lasted, counting its first and last month. */
export function postLength(
  item: Pick<Experience, "from" | "to" | "current">,
  today: Date,
): { years: number; months: number } {
  const monthIndex = (text: string) => {
    const [year = 0, month = 1] = text.split("-").map(Number);
    return year * 12 + month - 1;
  };
  const end =
    item.current || !item.to
      ? today.getUTCFullYear() * 12 + today.getUTCMonth()
      : monthIndex(item.to);
  const total = Math.max(0, end - monthIndex(item.from) + 1);
  return { years: Math.floor(total / 12), months: total % 12 };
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
export function experienceDates(
  locale: Locale,
  item: Pick<Experience, "from" | "to" | "current">,
  present: string,
): string {
  const end = item.current || !item.to ? present : monthText(locale, item.to);
  return `${monthText(locale, item.from)} – ${end}`;
}
