import { type ApiResult, apiRequest } from "@/shared/api/client";

// The Quran plan of each checker level (apps/api/src/features/quran/services/quranPlan.js): GET, PUT and DELETE
// /api/v1/content/quran-plans. Content admins and platform admins only. A plan is a list of days,
// each a range of ayat of one surah; children get one day a day. A level without a plan practises
// every ayah of the app, 5 ayat a lesson.

export const PLAN_LEVELS = ["beginner", "intermediate", "advanced"] as const;

/** A checker level, as the Quran planet names it. */
export type PlanLevel = (typeof PLAN_LEVELS)[number];

/** One day of a plan: a range of ayat of one surah. */
export type PlanDay = { surah: number; fromAyah: number; toAyah: number };

/** A level's plan; days is null when it has none. */
export type QuranPlan = {
  level: PlanLevel;
  days: PlanDay[] | null;
  updatedAt: string | null;
};

/** The most ayat in one day, as the API allows. */
export const MAX_DAY_AYAT = 20;

/** Ayat in a new day the editor adds. */
const NEW_DAY_AYAT = 3;

/**
 * The day the editor adds after `days`: the next ayat of the last day's surah, or after its last
 * ayah the next surah's first ayat (the first surah's for a plan with no day).
 */
export function nextDay(
  days: readonly PlanDay[],
  surahs: readonly { surah: number; ayat: number }[],
): PlanDay {
  const last = days.at(-1);
  const at = surahs.findIndex((item) => item.surah === last?.surah);
  const same = surahs[at];
  if (last && same && last.toAyah < same.ayat) {
    const toAyah = Math.min(same.ayat, last.toAyah + NEW_DAY_AYAT);
    return { surah: last.surah, fromAyah: last.toAyah + 1, toAyah };
  }
  const next = surahs[at + 1] ?? surahs[0];
  return { surah: next?.surah ?? 1, fromAyah: 1, toAyah: Math.min(next?.ayat ?? 1, NEW_DAY_AYAT) };
}

/** Each ayah of the days once, or the 1-based number of the first day with an ayah seen before. */
export function repeatedDay(days: readonly PlanDay[]): number | null {
  const seen = new Set<string>();
  for (const [index, day] of days.entries()) {
    for (let ayah = day.fromAyah; ayah <= day.toAyah; ayah += 1) {
      const key = `${day.surah}:${ayah}`;
      if (seen.has(key)) return index + 1;
      seen.add(key);
    }
  }
  return null;
}

/** The list after moving the entry at `index` one place (-1 up, 1 down); unchanged at an end. */
export function moved<T>(items: readonly T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (to < 0 || to >= items.length) return [...items];
  const next = [...items];
  [next[index], next[to]] = [next[to]!, next[index]!];
  return next;
}

const PLANS = "/api/v1/content/quran-plans";

export function listQuranPlans(token: string): Promise<ApiResult<{ plans: QuranPlan[] }>> {
  return apiRequest(PLANS, { token });
}

export function saveQuranPlan(
  token: string,
  level: PlanLevel,
  days: PlanDay[],
): Promise<ApiResult<{ plan: QuranPlan }>> {
  return apiRequest(`${PLANS}/${level}`, { method: "PUT", token, body: { days } });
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
