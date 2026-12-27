import { type ApiResult, apiRequest } from "@/shared/api/client";
import { type AgeBand, LEVELS, type Level, levelsOf } from "./content-list";

// Planets Content: each planet's content in the order children get it (GET /content/planets), and
// changing that order (PUT /content/planets/:planet/order; docs/contracts/planet-order.md). The
// Arabic planet's items and order are apart (arabic-order-api.ts).

/** The planets as the API names them; "character" is the Manners planet. */
export type OrderedPlanet = "quran" | "faith" | "character" | "story";

type Title = { en: string; ar: string | null };
export type SurahItem = { id: string; title: Title; ayat: { ayah: number; text: string }[] };
export type PlanetItem = {
  /** What an order is saved with: the same for every version of the content. */
  id: string;
  /** The published version, to open in its editor. */
  contentId: string;
  code: string | null;
  title: Title;
  ageBand: AgeBand;
  /** Every age band and level of a story that is for several. */
  ageBands?: AgeBand[];
  level: Level | null;
  levels?: Level[];
  /** Whether a child can open it on the planet, so a task can be linked to it. */
  playable?: boolean;
};
export type Planets = {
  quran: SurahItem[];
  faith: PlanetItem[];
  character: PlanetItem[];
  story: PlanetItem[];
  /** Every published task in order, whatever its planet. */
  tasks: TaskItem[];
};
/** `linked`: completed by a lesson or story, so it stays on that content's planet. */
export type TaskItem = { id: string; contentId: string; linked: boolean };

export async function listPlanets(token: string): Promise<ApiResult<Planets>> {
  const result = await apiRequest<{ planets: Omit<Planets, "tasks">; tasks: TaskItem[] }>(
    "/api/v1/content/planets",
    { token },
  );
  if (!result.ok) return result;
  return { ok: true, data: { ...result.data.planets, tasks: result.data.tasks } };
}

/** `tasks`: only the tasks of one planet, or the family tasks; the others keep their places. */
export const savePlanetOrder = (token: string, planet: OrderedPlanet | "tasks", items: string[]) =>
  apiRequest<unknown>(`/api/v1/content/planets/${planet}/order`, {
    token,
    method: "PUT",
    body: { items },
  });

/** Faith and Manners lessons are the same kind of lesson, so they can change places. */
export const OTHER_PLANET = { faith: "character", character: "faith" } as const;

/** A list of Planets Content: a planet's lessons at one level (null: with no level yet). */
export type Shelf = { planet: "faith" | "character" | "story"; level: Level | null };
export const shelfName = ({ planet, level }: Shelf) => `${planet}:${level ?? "none"}`;

/** The list of a planet's tasks, or of the family tasks. */
export const taskList = (place: string) => `tasks:${place}`;
/** Where a task of the list `from` is, or null when the list is not of tasks. */
export const taskPlaceOf = (from: string) =>
  from.startsWith("tasks:") ? from.slice("tasks:".length) : null;

/** Where a list's name puts it, or null for a list whose items stay, such as the surahs. */
export function shelfOf(name: string): Shelf | null {
  const [planet, level] = name.split(":");
  if (planet !== "faith" && planet !== "character" && planet !== "story") return null;
  return { planet, level: LEVELS.find((item) => item === level) ?? null };
}

/**
 * Whether an item of the list `from` can be dropped on `to`: another level of its planet, or the
 * other of Faith and Manners. A published story has no form to change its level in. A task goes to any
 * planet but Story, whose tasks belong to its stories. A family task is another kind of thing, which
 * is on no planet, so it stays where it is and no task becomes one.
 */
export function canDrop(from: string, to: { planet: string; level?: Level }) {
  const place = taskPlaceOf(from);
  if (place) {
    const planets = ["quran", "arabic", "faith", "character"];
    return (
      place !== "family" &&
      to.level === undefined &&
      to.planet !== place &&
      planets.includes(to.planet)
    );
  }
  const shelf = shelfOf(from);
  if (!shelf || shelf.planet === "story") return false;
  if (shelf.planet === to.planet) return to.level !== undefined && to.level !== shelf.level;
  return OTHER_PLANET[shelf.planet] === to.planet;
}

/** Whether it is in this level's list: a story for several levels is in each of theirs. */
export const isAtLevel = (
  item: { level?: string | null; levels?: string[] },
  level: Level | null,
) => {
  const levels = levelsOf(item);
  return level === null ? levels.length === 0 : levels.includes(level);
};

/** The planet's whole order after one level's items took a new one, the other levels as they were. */
export function withLevelOrder(items: PlanetItem[], level: Level | null, ids: string[]) {
  const next = ids.values();
  return items.map((item) => (isAtLevel(item, level) ? (next.next().value ?? item.id) : item.id));
}

/** The list with `id` put just before or after `target`. The same list when nothing moves. */
export function placed(ids: string[], id: string, target: string, side: "before" | "after") {
  if (id === target) return ids;
  const rest = ids.filter((item) => item !== id);
  const at = rest.indexOf(target) + (side === "after" ? 1 : 0);
  const next = [...rest.slice(0, at), id, ...rest.slice(at)];
  return next.every((item, index) => item === ids[index]) ? ids : next;
}

export const PLACES = ["first", "up", "down", "last"] as const;
export type Place = (typeof PLACES)[number];

/** The list with the item at `index` moved: to the first or last place, or one up or down. */
export function movedTo(ids: string[], index: number, place: Place) {
  const last = ids.length - 1;
  const to = { first: 0, up: Math.max(index - 1, 0), down: Math.min(index + 1, last), last }[place];
  const next = [...ids];
  next.splice(to, 0, ...next.splice(index, 1));
  return next;
}
