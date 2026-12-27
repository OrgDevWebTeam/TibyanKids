import type { Locale } from "./config";

/**
 * Digits shown in the Arabic UI: Latin (0-9) for now. Use "arab" for Arabic-Indic digits (٠-٩).
 * Open decision for the design team; changing this one value changes every number and date.
 */
export const ARABIC_NUMBERING: "latn" | "arab" = "latn";

function intlLocale(locale: Locale): string {
  return locale === "ar" ? `ar-u-nu-${ARABIC_NUMBERING}` : locale;
}

/** A number in the conventions of the page language. */
export function formatNumber(
  locale: Locale,
  value: number,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(intlLocale(locale), options).format(value);
}

/** A date in the conventions of the page language. */
export function formatDate(
  locale: Locale,
  date: Date,
  options: Intl.DateTimeFormatOptions = { dateStyle: "long" },
): string {
  return new Intl.DateTimeFormat(intlLocale(locale), options).format(date);
}

/** Fills `{name}` slots in dictionary text with numbers in the page language, e.g. "{done} of {total}". */
export function formatTemplate(
  locale: Locale,
  text: string,
  values: Record<string, number>,
): string {
  return text.replace(/\{(\w+)\}/g, (slot, name: string) => {
    const value = values[name];
    return value === undefined ? slot : formatNumber(locale, value);
  });
}

/** Text for each CLDR plural category. Arabic uses all six; English uses "one" and "other". */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

/** Picks the right plural form for `count`; `{count}` in the text becomes the formatted number. */
export function plural(locale: Locale, count: number, forms: PluralForms): string {
  const category = new Intl.PluralRules(locale).select(count);
  const text = forms[category] ?? forms.other;
  return text.replace("{count}", formatNumber(locale, count));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * How long ago a date was, in the page language and its largest whole unit: "today",
 * "yesterday", "3 weeks ago", "3 months ago" ("قبل 3 أشهر"). Dates after `now` count as today.
 */
export function formatSince(locale: Locale, date: Date, now: Date): string {
  const format = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  const days = Math.max(0, Math.floor((now.getTime() - date.getTime()) / DAY_MS));
  if (days < 7) return format.format(-days, "day");
  if (days < 30) return format.format(-Math.floor(days / 7), "week");
  if (days < 365) return format.format(-Math.floor(days / 30), "month");
  return format.format(-Math.floor(days / 365), "year");
}

const MINUTE_MS = 60 * 1000;

/**
 * How long ago something happened, to the hour within a day: "now", "5 minutes ago", "2 hours
 * ago" ("قبل ساعتين"), then as `formatSince`.
 */
export function formatAgo(locale: Locale, date: Date, now: Date): string {
  const format = new Intl.RelativeTimeFormat(intlLocale(locale), { numeric: "auto" });
  const minutes = Math.max(0, Math.floor((now.getTime() - date.getTime()) / MINUTE_MS));
  if (minutes < 1) return format.format(0, "second");
  if (minutes < 60) return format.format(-minutes, "minute");
  if (minutes < 24 * 60) return format.format(-Math.floor(minutes / 60), "hour");
  return formatSince(locale, date, now);
}
