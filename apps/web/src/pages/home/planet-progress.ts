import { getArabicProgress } from "@/features/arabic/arabic-api";
import { getQuranAyat } from "@/features/quran/quran-progress";
import { apiRequest } from "@/lib/api/client";
import { type HomePlanet } from "./home-world";

/**
 * How much of each planet the child has done, 1 to 100, for its ring on the journey map: "In
 * progress" (an arc and the percentage) and "Completed" (100, the full ring). A planet that is not
 * here rests as "Not started": nothing done yet, or no progress from the API. Arabic counts its
 * letters, words, meanings and sentences, Quran the ayat of its surahs, and the others their lessons.
 */
export type PlanetProgress = Partial<Record<HomePlanet, number>>;

export type Count = { done: number; items: number };

/** The lessons of the planets that have a list of them, for "Lesson 3 of 5". */
export type PlanetLessons = Partial<Record<HomePlanet, Count>>;

/** The whole percentage of these counts together, rounded down so 100 means all of it. */
export function percentDone(counts: readonly Count[]): number | undefined {
  const done = counts.reduce((sum, count) => sum + count.done, 0);
  const items = counts.reduce((sum, count) => sum + count.items, 0);
  if (!(items > 0)) return undefined;
  const percent = Math.min(100, Math.floor((done / items) * 100));
  return percent > 0 ? percent : undefined;
}

type LessonCount = { completed: number; total: number };

/** GET /api/v1/children/:id/planet-progress (docs/contracts/child-dashboard.md). */
const getLessonCounts = (token: string, childId: string) =>
  apiRequest<{ progress: Record<"character" | "faith" | "story", LessonCount> }>(
    `/api/v1/children/${encodeURIComponent(childId)}/planet-progress`,
    { token },
  );

const toCount = ({ completed, total }: LessonCount): Count => ({ done: completed, items: total });

/** Each planet's counts as the API sends them; a planet whose read fails is left out. */
async function readPlanets(token: string, childId: string) {
  const [arabic, quran, others] = await Promise.all([
    getArabicProgress(token, childId),
    getQuranAyat(token, childId),
    getLessonCounts(token, childId),
  ]);
  const lessons: PlanetLessons = others.ok
    ? {
        manners: toCount(others.data.progress.character),
        faith: toCount(others.data.progress.faith),
        story: toCount(others.data.progress.story),
      }
    : {};
  const counts: Partial<Record<HomePlanet, Count[]>> = {
    ...(arabic.ok ? { arabic: Object.values(arabic.data) } : {}),
    ...(quran.ok ? { quran: [quran.data] } : {}),
    ...Object.fromEntries(Object.entries(lessons).map(([planet, count]) => [planet, [count]])),
  };
  // An Arabic lesson teaches one letter.
  if (arabic.ok) lessons.arabic = arabic.data.letters;
  return { counts, lessons };
}

/** Reads the planets' progress; a planet whose read fails has none. */
export async function loadPlanetProgress(
  token: string,
  childId: string,
): Promise<{ progress: PlanetProgress; lessons: PlanetLessons }> {
  const { counts, lessons } = await readPlanets(token, childId);
  const progress: PlanetProgress = {};
  for (const [planet, count] of Object.entries(counts) as [HomePlanet, Count[]][]) {
    const percent = percentDone(count);
    if (percent) progress[planet] = percent;
  }
  return { progress, lessons };
}

/** What the child finished on each planet and all there is, for the parent's pages. */
export type PlanetSteps = Partial<Record<HomePlanet, Count>>;

/** Each planet's steps together; a planet whose read fails is left out. */
export async function loadPlanetSteps(token: string, childId: string): Promise<PlanetSteps> {
  const { counts } = await readPlanets(token, childId);
  return Object.fromEntries(
    Object.entries(counts).map(([planet, list]) => [
      planet,
      {
        done: list.reduce((sum, { done }) => sum + done, 0),
        items: list.reduce((sum, { items }) => sum + items, 0),
      },
    ]),
  );
}

/** The ring's percentage, but at least 1 once the child finished something: it is not "0%". */
export const stepsPercent = (count: Count): number =>
  percentDone([count]) ?? (count.items > 0 && count.done > 0 ? 1 : 0);

/** The lesson the child is on, from 1; undefined with none, or once all are done. */
export function currentLesson(count: Count | undefined) {
  if (!count || count.done >= count.items) return undefined;
  return { number: count.done + 1, total: count.items };
}
