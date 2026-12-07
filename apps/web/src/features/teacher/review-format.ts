import { type Locale } from "@/i18n/config";
import { type TeacherNote } from "./teacher-api";

// How the Quran reviews name a recording and what they let the teacher answer. Pure, so it is easy
// to test.

/** An ayah's surah names, as GET /api/v1/quran/ayat sends them. */
type SurahNames = { surah: number; surahNameAr: string; surahNameEn: string };

/** The surah's name in the page language, from the API's ayat, or its number. */
export function surahName(locale: Locale, ayat: SurahNames[], surah: number): string {
  const found = ayat.find((item) => item.surah === surah);
  if (!found) return String(surah);
  return locale === "ar" ? found.surahNameAr : found.surahNameEn;
}

/**
 * The decisions the review design offers (Correct, well done; Needs more practice), of those the
 * API takes for this note. The API also takes "poor audio", which the design does not show yet.
 */
export function offeredDecisions(note: TeacherNote): ("correct" | "needs_practice")[] {
  return (["correct", "needs_practice"] as const).filter((decision) =>
    note.decisions.includes(decision),
  );
}
