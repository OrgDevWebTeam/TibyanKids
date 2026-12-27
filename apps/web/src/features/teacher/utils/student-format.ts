import { type MyStudent } from "@/features/teacher/api/students-api";

// Assignments do not say it: only an Arabic level means Arabic, all others Quran
/** The subject the teacher teaches this child. */
export const subjectOf = (child: Pick<MyStudent, "quranLevel" | "arabicLevel">) =>
  child.quranLevel === null && child.arabicLevel !== null ? "arabic" : "quran";
