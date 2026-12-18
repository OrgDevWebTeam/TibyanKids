import { type MyStudent } from "./teacher-api";
import { inJuzAmma } from "./review-format";

// How "My students" (Figma "Teacher dashboard", 12 · My students) names a child's subject and
// level. Pure, so it is easy to test.

/**
 * The subject the teacher teaches this child. Assignments do not record one, so a child with only
 * an Arabic level is an Arabic student, and every other child a Quran student.
 */
export const subjectOf = (child: Pick<MyStudent, "quranLevel" | "arabicLevel">) =>
  child.quranLevel === null && child.arabicLevel !== null ? "arabic" : "quran";

/** What the level line says: "Juz’ Amma · Level 2", "Level 2", "Letters · Stage 3", or nothing. */
export function levelOf(
  child: Pick<MyStudent, "quranLevel" | "arabicLevel" | "current">,
): { kind: "juzAmma" | "quran" | "letters"; level: number } | undefined {
  if (subjectOf(child) === "arabic") return { kind: "letters", level: child.arabicLevel ?? 0 };
  if (child.quranLevel === null) return undefined;
  const juzAmma = child.current !== null && inJuzAmma(child.current.surah);
  return { kind: juzAmma ? "juzAmma" : "quran", level: child.quranLevel };
}
