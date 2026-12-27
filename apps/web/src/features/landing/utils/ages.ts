import { type Locale } from "@/shared/i18n/config";
import { type PluralForms, formatTemplate } from "@/shared/i18n/format";
import { type Dictionary } from "@/shared/i18n/locale-data";

type Text = Dictionary["landing"];

/** The ages the platform serves, and each stage's range; the last is open: 12 and over (Osama, 17/12). */
export const AGES = { min: 6, max: null };
export const BANDS = [
  { id: "explorer", min: 6, max: 8 },
  { id: "navigator", min: 9, max: 11 },
  { id: "captain", min: 12, max: null },
] as const;
export type Band = (typeof BANDS)[number];

/** The ages in words. */
function range(
  locale: Locale,
  { min, max }: { min: number; max: number | null },
  closed: PluralForms,
  open: PluralForms,
): string {
  const form = new Intl.PluralRules(locale).select(max ?? min) === "few" ? "few" : "other";
  if (max === null) return formatTemplate(locale, open[form] ?? open.other, { min });
  return formatTemplate(locale, closed[form] ?? closed.other, { min, max });
}

/** An age range in a sentence, open at the end when there is none. */
export const ageRange = (locale: Locale, t: Text, ages: { min: number; max: number | null }) =>
  range(locale, ages, t.rangeFormat, t.rangeOpen);

/** The same on a tab or a tag, where it is short: "6–8 سنوات". */
export const shortRange = (locale: Locale, t: Text, band: Band) =>
  t.ages.range.replace("{range}", range(locale, band, t.ages.short, t.ages.shortOpen));
