import { type Locale } from "@/shared/i18n/config";
import { type TeacherNote } from "@/features/teacher/api/teacher-api";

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

// The recitation review (Figma "Teacher dashboard", 11 · Recitation review).

/** How sure the AI was: its least sure finding, as Low, Medium or High and a whole percent. */
export function confidenceOf(
  findings: { confidence: number }[],
): { level: "low" | "medium" | "high"; percent: number } | undefined {
  if (findings.length === 0) return undefined;
  const lowest = Math.min(...findings.map((finding) => finding.confidence));
  const percent = Math.round(lowest * 100);
  return { level: lowest < 0.7 ? "low" : lowest < 0.85 ? "medium" : "high", percent };
}

/** The word of the ayah a finding is about (1 = the first word), or undefined. */
export function ayahWord(text: string | undefined, wordIndex: number): string | undefined {
  return text?.trim().split(/\s+/)[wordIndex - 1];
}

/** The design's level number: beginner 1, intermediate 2, advanced 3. */
export const levelNumber = (level: "beginner" | "intermediate" | "advanced") =>
  ({ beginner: 1, intermediate: 2, advanced: 3 })[level];

/** Juz’ Amma, the 30th part, holds surahs 78 to 114. */
export const inJuzAmma = (surah: number) => surah >= 78;

export type FocusArea =
  "memorization" | "haraka" | "letters" | "madd" | "ghunnah" | "qalqalah" | "tajweed";

const FOCUS_OF: Record<string, FocusArea> = {
  ERR_MEM_OMISSION: "memorization",
  ERR_MEM_SUBSTITUTION: "memorization",
  ERR_MEM_INSERTION: "memorization",
  ERR_PRON_LETTER_SUB: "letters",
  ERR_PRON_HARAKA: "haraka",
  ERR_PRON_MADD_ASLI_SHORT: "madd",
  ERR_TAJ_MADD_SHORT: "madd",
  ERR_TAJ_GHONNA_OMIT: "ghunnah",
  ERR_TAJ_QALQALA_OMIT: "qalqalah",
  ERR_TAJ_UNMAPPED: "tajweed",
};

/** The areas a child's repeated mistakes fall in, most repeated first, each once. */
export function focusAreas(codes: string[]): FocusArea[] {
  const areas = codes.map((code) => FOCUS_OF[code]).filter((area) => area !== undefined);
  return [...new Set(areas)];
}

/** The last ayah of a surah the API serves, or undefined. */
export function lastAyahOf(ayat: { surah: number; ayah: number }[], surah: number) {
  const numbers = ayat.filter((item) => item.surah === surah).map((item) => item.ayah);
  return numbers.length > 0 ? Math.max(...numbers) : undefined;
}
