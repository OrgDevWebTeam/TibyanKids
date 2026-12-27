import { apiRequest } from "@/shared/api/client";
import { type HomePlanet } from "./home-world";

/**
 * How much of each planet the child has done, 1 to 100, for its ring on the journey map: "In
 * progress" (an arc and the percentage) and "Completed" (100, the full ring). A planet that is not
 * here rests as "Not started": nothing done yet, or no progress from the API. Every planet counts
 * only what the content admin set for the child: the Quran plan and the Arabic items of their level,
 * and the lessons and stories of their level and age band. So 100 is reached with all of it done.
 */
export type PlanetProgress = Partial<Record<HomePlanet, number>>;

export type Count = { done: number; items: number };

/** The lessons of the planets that have a list of them, for "Lesson 3 of 5". */
export type PlanetLessons = Partial<Record<HomePlanet, Count>>;

/** The whole percentage, rounded down so 100 means all of it. */
export function percentDone({ done, items }: Count): number | undefined {
  if (!(items > 0)) return undefined;
  const percent = Math.min(100, Math.floor((done / items) * 100));
  return percent > 0 ? percent : undefined;
}

type ApiPlanet = "quran" | "arabic" | "character" | "faith" | "story";
const HOME: Record<ApiPlanet, HomePlanet> = {
  quran: "quran",
  arabic: "arabic",
  character: "manners",
  faith: "faith",
  story: "story",
};

/**
 * Reads the planets' progress: GET /api/v1/children/:id/planet-progress
 * (docs/contracts/child-dashboard.md). There is none when the read fails.
 */
export async function loadPlanetProgress(
  token: string,
  childId: string,
): Promise<{ progress: PlanetProgress; lessons: PlanetLessons }> {
  const result = await apiRequest<{
    progress: Partial<Record<ApiPlanet, { completed: number; total: number }>>;
  }>(`/api/v1/children/${encodeURIComponent(childId)}/planet-progress`, { token });
  const progress: PlanetProgress = {};
  const lessons: PlanetLessons = {};
  if (!result.ok) return { progress, lessons };
  for (const [name, planet] of Object.entries(HOME) as [ApiPlanet, HomePlanet][]) {
    const found = result.data.progress[name];
    if (!found) continue;
    const count = { done: found.completed, items: found.total };
    const percent = percentDone(count);
    if (percent) progress[planet] = percent;
    // An ayah is not a lesson
    if (name !== "quran") lessons[planet] = count;
  }
  return { progress, lessons };
}

/** The lesson the child is on, from 1; undefined with none, or once all are done. */
export function currentLesson(count: Count | undefined) {
  if (!count || count.done >= count.items) return undefined;
  return { number: count.done + 1, total: count.items };
}
