import { type MyStudent } from "@/features/teacher/api/students-api";

/**
 * The subject the teacher teaches this child. Assignments do not record one, so a child with only
 * an Arabic level is an Arabic student, and every other child a Quran student.
 */
export const subjectOf = (child: Pick<MyStudent, "quranLevel" | "arabicLevel">) =>
  child.quranLevel === null && child.arabicLevel !== null ? "arabic" : "quran";
