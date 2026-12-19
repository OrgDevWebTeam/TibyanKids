import { type Locale } from "@/i18n/config";
import { type Honorific } from "@/lib/api/teacher-profile";
import { countryName } from "./profile-format";

// A nationality as the Sessions design writes it ("Jordanian", "أردني/ة"). The browser names
// countries, not nationalities, so the usual ones are here; any other shows the country's name.
// The Arabic has both forms, as the design's list does, until the teacher says how they are called.

const NATIONALITIES: Record<string, Record<Locale, string>> = {
  AE: { en: "Emirati", ar: "إماراتي/ة" },
  BH: { en: "Bahraini", ar: "بحريني/ة" },
  CA: { en: "Canadian", ar: "كندي/ة" },
  DZ: { en: "Algerian", ar: "جزائري/ة" },
  EG: { en: "Egyptian", ar: "مصري/ة" },
  GB: { en: "British", ar: "بريطاني/ة" },
  ID: { en: "Indonesian", ar: "إندونيسي/ة" },
  IN: { en: "Indian", ar: "هندي/ة" },
  IQ: { en: "Iraqi", ar: "عراقي/ة" },
  JO: { en: "Jordanian", ar: "أردني/ة" },
  KW: { en: "Kuwaiti", ar: "كويتي/ة" },
  LB: { en: "Lebanese", ar: "لبناني/ة" },
  LY: { en: "Libyan", ar: "ليبي/ة" },
  MA: { en: "Moroccan", ar: "مغربي/ة" },
  MR: { en: "Mauritanian", ar: "موريتاني/ة" },
  MY: { en: "Malaysian", ar: "ماليزي/ة" },
  OM: { en: "Omani", ar: "عُماني/ة" },
  PK: { en: "Pakistani", ar: "باكستاني/ة" },
  PS: { en: "Palestinian", ar: "فلسطيني/ة" },
  QA: { en: "Qatari", ar: "قطري/ة" },
  SA: { en: "Saudi", ar: "سعودي/ة" },
  SD: { en: "Sudanese", ar: "سوداني/ة" },
  SO: { en: "Somali", ar: "صومالي/ة" },
  SY: { en: "Syrian", ar: "سوري/ة" },
  TN: { en: "Tunisian", ar: "تونسي/ة" },
  TR: { en: "Turkish", ar: "تركي/ة" },
  US: { en: "American", ar: "أمريكي/ة" },
  YE: { en: "Yemeni", ar: "يمني/ة" },
};

/** "JO" → "Jordanian" / "أردني/ة"; a code not in the list → the country's name. */
export function nationalityName(
  locale: Locale,
  code: string,
  honorific?: Honorific | null,
): string {
  const name = NATIONALITIES[code.toUpperCase()]?.[locale] ?? countryName(locale, code);
  if (!honorific) return name;
  return name.replace(/\/ة$/u, honorific === "ustadha" ? "ة" : "");
}
