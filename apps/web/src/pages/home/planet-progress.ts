import { getArabicProgress } from "@/features/arabic/arabic-api";
import { getQuranAyat } from "@/features/quran/quran-progress";
import { type HomePlanet } from "./home-world";

/**
 * How much of each planet the child has done, 1 to 100, for its ring on the journey map: "In
 * progress" (an arc and the percentage) and "Completed" (100, the full ring). A planet that is not
 * here rests as "Not started": nothing done yet, or no progress from the API. Only Arabic (its
 * letters, words and meanings) and Quran (the ayat of its surahs) have one so far.
 */
export type PlanetProgress = Partial<Record<HomePlanet, number>>;

type Count = { done: number; items: number };

/** The whole percentage of these counts together, rounded down so 100 means all of it. */
export function percentDone(counts: readonly Count[]): number | undefined {
  const done = counts.reduce((sum, count) => sum + count.done, 0);
  const items = counts.reduce((sum, count) => sum + count.items, 0);
  if (!(items > 0)) return undefined;
  const percent = Math.min(100, Math.floor((done / items) * 100));
  return percent > 0 ? percent : undefined;
}

/** Reads the planets' progress; a planet whose read fails (a child's own login may not) has none. */
export async function loadPlanetProgress(token: string, childId: string): Promise<PlanetProgress> {
  const [arabic, quran] = await Promise.all([
    getArabicProgress(token, childId),
    getQuranAyat(token, childId),
  ]);
  const arabicDone = arabic.ok ? percentDone(Object.values(arabic.data)) : undefined;
  const quranDone = quran.ok ? percentDone([quran.data]) : undefined;
  return {
    ...(arabicDone ? { arabic: arabicDone } : {}),
    ...(quranDone ? { quran: quranDone } : {}),
  };
}
