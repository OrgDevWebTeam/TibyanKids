import { type ApiResult, apiRequest } from "@/lib/api/client";

// The Quran plan of each checker level (apps/api/src/quran/quranPlan.js): GET, PUT and DELETE
// /api/v1/content/quran-plans. Content admins and platform admins only. A level without a plan
// practises every ayah of the app. Children get one lesson of the plan a day.

export const PLAN_LEVELS = ["beginner", "intermediate", "advanced"] as const;

/** A checker level, as the Quran planet names it. */
export type PlanLevel = (typeof PLAN_LEVELS)[number];

/**
 * A level's plan; surah, fromAyah and toAyah are null when it has none. ayatPerLesson: the ayat of
 * one daily lesson (the API's default, 5, without a plan).
 */
export type QuranPlan = {
  level: PlanLevel;
  surah: number | null;
  fromAyah: number | null;
  toAyah: number | null;
  ayatPerLesson: number;
  updatedAt: string | null;
};

export type PlanRange = { surah: number; fromAyah: number; toAyah: number; ayatPerLesson: number };

/** The choices for the ayat of a lesson: the longest surah of the app has 7. */
export const LESSON_SIZES = [1, 2, 3, 4, 5, 6, 7] as const;

const PLANS = "/api/v1/content/quran-plans";

export function listQuranPlans(token: string): Promise<ApiResult<{ plans: QuranPlan[] }>> {
  return apiRequest(PLANS, { token });
}

export function saveQuranPlan(
  token: string,
  level: PlanLevel,
  range: PlanRange,
): Promise<ApiResult<{ plan: QuranPlan }>> {
  return apiRequest(`${PLANS}/${level}`, { method: "PUT", token, body: range });
}

export function clearQuranPlan(
  token: string,
  level: PlanLevel,
): Promise<ApiResult<{ plan: QuranPlan }>> {
  return apiRequest(`${PLANS}/${level}`, { method: "DELETE", token });
}

/** The app's surahs, in order, with their names and how many ayat each has. */
export function surahsOf(
  ayat: { surah: number; ayah: number; surahNameAr: string; surahNameEn: string }[],
) {
  const surahs = new Map<number, { surah: number; nameAr: string; nameEn: string; ayat: number }>();
  for (const { surah, ayah, surahNameAr, surahNameEn } of ayat) {
    const known = surahs.get(surah);
    surahs.set(surah, {
      surah,
      nameAr: surahNameAr,
      nameEn: surahNameEn,
      ayat: Math.max(known?.ayat ?? 0, ayah),
    });
  }
  return [...surahs.values()].sort((a, b) => a.surah - b.surah);
}
