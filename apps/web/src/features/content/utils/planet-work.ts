import { type ApiResult } from "@/shared/api/client";
import { type ContentRow, readContentPage } from "./content-list";

// What Planets Content shows on each planet besides the lessons children get in order: its published
// tasks, and everything of the planet that waits for review (docs/contracts/planet-order.md).

/** The planets as Planets Content names them; "character" is the Manners planet. */
export const PLANETS = ["quran", "arabic", "faith", "character", "story"] as const;
export type PlanetName = (typeof PLANETS)[number];

/** Where tasks are: on a planet, or family tasks, which are on none. */
export const PLACES = [...PLANETS, "family"] as const;
export type PlaceName = (typeof PLACES)[number];

export type PlanetWork = Record<PlaceName, { tasks: ContentRow[]; waiting: ContentRow[] }>;

/** The planet the content is on; none for a family task. */
export function planetOfRow({ type, domain }: Pick<ContentRow, "type" | "domain">) {
  // A story and its task are Future skills, which is the Story planet
  if (type === "story" || domain === "future_skills") return "story";
  if (type === "task" && !domain) return "family";
  return PLANETS.find((planet) => planet === domain) ?? null;
}

/** The API's most rows on one page. */
const ROWS = 100;

/** Reads every page of the list. */
async function all(token: string, asked: Record<string, string>): Promise<ApiResult<ContentRow[]>> {
  const rows: ContentRow[] = [];
  for (let page = 1, pages = 1; page <= pages; page += 1) {
    const query = new URLSearchParams({
      ...asked,
      sort: "edited",
      page: String(page),
      limit: String(ROWS),
    });
    const result = await readContentPage(token, `/api/v1/content?${query.toString()}`);
    if (!result.ok) return result;
    rows.push(...result.data.items);
    pages = result.data.pages;
  }
  return { ok: true, data: rows };
}

/** Reads the tasks, and what is not live yet. */
export async function listPlanetWork(token: string): Promise<ApiResult<PlanetWork>> {
  const [tasks, waiting] = await Promise.all([
    all(token, { type: "task", status: "published" }),
    all(token, { statuses: "in_review,approved" }),
  ]);
  if (!tasks.ok) return tasks;
  if (!waiting.ok) return waiting;
  return { ok: true, data: onPlanets(tasks.data, waiting.data) };
}

/** Puts each item on its planet. */
export function onPlanets(tasks: ContentRow[], waiting: ContentRow[]): PlanetWork {
  const stories = new Set(waiting.filter((row) => row.type === "story").map((row) => row.id));
  // A waiting story's own task is sent and opened with it, so the story alone stands for both
  const own = waiting.filter(
    (row) => !(row.story && stories.has(row.story.id) && planetOfRow(row) === "story"),
  );
  return Object.fromEntries(
    PLACES.map((planet) => {
      const here = (row: ContentRow) => planetOfRow(row) === planet;
      return [planet, { tasks: tasks.filter(here), waiting: own.filter(here) }];
    }),
  ) as PlanetWork;
}
