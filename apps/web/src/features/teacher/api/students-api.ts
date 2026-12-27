import type { LevelName } from "@/shared/utils/levels";
import { type ApiResult, apiRequest } from "@/shared/api/client";
import { BASE, type TeacherChild, type ApiChild, toChild } from "./teacher-api";

/** Where the child keeps making the same mistake: the surah's names, the ayah, how often. */
export type BiggestGap = {
  surah: number;
  name: { en: string; ar: string } | null;
  ayah: number;
  count: number;
};

/** Why a teacher may open a child's progress. The API accepts these only. */
export const ACCESS_REASONS = [
  "lesson_preparation",
  "progress_review",
  "parent_question",
  "support_request",
  "child_safety",
] as const;

/** Says why this teacher opens the child's progress. The reason is sent in the body only. */
export function openStudentProgress(token: string, childId: string, reason: string) {
  return apiRequest<unknown>(`${BASE}/children/${encodeURIComponent(childId)}/access`, {
    method: "POST",
    token,
    body: { reason },
  });
}

/** A surah's name in both languages, as the API sends it. */
type SurahNameBoth = { en: string; ar: string };

/** One child of "My students" (GET /teacher/children, docs/contracts/teacher-students.md). */
export type MyStudent = TeacherChild & {
  level: LevelName | null;
  quranLevel: number | null;
  arabicLevel: number | null;
  /** Where the child is in the Quran, or null before they start. */
  current: { surah: number; name: SurahNameBoth; ayah: number } | null;
  /** The newest decided recitation, by any of the child's teachers, or null. */
  lastReview: {
    decision: "correct" | "needs_practice" | "poor_audio";
    reviewedAt: string;
  } | null;
  /** How many messages this teacher wrote to the parent ("Session notes · 2 from you"). */
  messagesSent: number;
  /** The platform asks why before it shows this child's progress, which is empty until then. */
  reasonRequired?: boolean;
};

type ApiStudent = ApiChild & Partial<Omit<MyStudent, keyof TeacherChild>>;

/** Reads one child of GET /teacher/children. Pure, so it is easy to test. */
export function toStudent(child: ApiStudent): MyStudent {
  return {
    ...toChild(child),
    level: child.level ?? null,
    quranLevel: child.quranLevel ?? null,
    arabicLevel: child.arabicLevel ?? null,
    current: child.current ?? null,
    ...(child.reasonRequired ? { reasonRequired: true } : {}),
    lastReview: child.lastReview
      ? { decision: child.lastReview.decision, reviewedAt: child.lastReview.reviewedAt }
      : null,
    messagesSent: child.messagesSent ?? 0,
  };
}

/** The children assigned to this teacher now (GET /api/v1/teacher/children). */
export async function listMyStudents(token: string): Promise<ApiResult<MyStudent[]>> {
  const result = await apiRequest<{ children: ApiStudent[] }>(`${BASE}/children`, { token });
  return result.ok ? { ok: true, data: result.data.children.map(toStudent) } : result;
}

/** Gives the child a level. */
export function assignStudentLevel(token: string, id: string, level: LevelName) {
  return apiRequest<{ level: LevelName }>(`${BASE}/children/${id}/level`, {
    method: "PATCH",
    token,
    body: { level },
  });
}

/** A surah of the app, and whether the child's Quran teacher says they know it by heart. */
export type StudentSurah = {
  surah: number;
  name: { en: string; ar: string };
  ayat: number;
  /** How many of its ayahs the child recited right. */
  ayatRight: number;
  memorized: boolean;
};

/** The address of the surahs a child knows. */
const surahsPath = (childId: string) =>
  `${BASE}/children/${encodeURIComponent(childId)}/memorized-surahs`;

/** "not-quran": the teacher gives only Arabic, so this is not theirs to say. */
export async function listStudentSurahs(
  token: string,
  childId: string,
): Promise<StudentSurah[] | "not-quran" | "failed"> {
  const result = await apiRequest<{ surahs: StudentSurah[] }>(surahsPath(childId), { token });
  if (result.ok) return result.data.surahs;
  return result.error.code === "not_quran_teacher" ? "not-quran" : "failed";
}

/** Says the child knows this surah by heart, or takes it back. */
export async function markSurahMemorized(
  token: string,
  childId: string,
  surah: number,
  memorized: boolean,
): Promise<boolean> {
  const result = await apiRequest<unknown>(`${surahsPath(childId)}/${surah}`, {
    method: "PUT",
    token,
    body: { memorized },
  });
  return result.ok;
}
