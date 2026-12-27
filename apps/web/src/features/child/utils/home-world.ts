import { type PlanetName } from "@/features/child/components/placement/planet-art";
import { type PlanRow } from "./plan-rows";

// The Space home (Figma "Child World · 6–8", sections 5 and 9): the five
// planets, the rocket parked by the child's planet and the pet in its ship.
// Pure parts and the little the home keeps on this device, so they are easy to test.

/** A planet of the journey map: the Story planet took the Future skills planet's place. */
export type HomePlanet = Exclude<PlanetName, "future"> | "story";

/** The planets in the map's order, from its start: Arabic (the default home planet) to Story. */
export const HOME_PLANETS: readonly HomePlanet[] = ["arabic", "quran", "manners", "faith", "story"];

/**
 * Each planet's colour (world/planet/*): its glow, its dot, and its ring and tag when the rocket
 * is there. The Story planet uses world/planet/future.
 */
export const PLANET_COLOR: Record<PlanetName | "story", string> = {
  arabic: "#ffc53d",
  manners: "#ff7a59",
  faith: "#ff8ad8",
  quran: "#7c5cff",
  future: "#71e3ab",
  story: "#71e3ab",
};

/** The planet of a growth domain, as the API names them. */
const DOMAIN_PLANET: Record<string, PlanetName> = {
  faith: "faith",
  quran: "quran",
  arabic: "arabic",
  character: "manners",
  future_skills: "future",
};

/**
 * The planet a mission belongs to (its colour in the missions pop-up): an ayah is the Quran's, the
 * Arabic day the Arabic planet's, a lesson its domain's. A lesson with no known domain belongs to
 * no planet.
 */
export function missionPlanet(row: PlanRow): PlanetName | undefined {
  if (row.kind === "ayah") return "quran";
  if (row.kind === "arabic") return "arabic";
  // A story is the Story planet's, whatever its domain (the API counts a Character story there).
  if (row.type === "story") return "future";
  return domainPlanet(row.domain);
}

/** The planet of a growth domain; none without one. */
export function domainPlanet(domain: string | undefined): PlanetName | undefined {
  return domain ? DOMAIN_PLANET[domain] : undefined;
}

/**
 * Today's missions of one planet, in the plan's order. The Story planet stands for the Future
 * skills domain (it took that planet's place).
 */
export function planetMissions(rows: readonly PlanRow[], planet: HomePlanet): PlanRow[] {
  const name = planet === "story" ? "future" : planet;
  return rows.filter((row) => missionPlanet(row) === name);
}

/** Where the home keeps the rocket's planet (child id to planet) and who was greeted. */
export const HOME_STORAGE_KEY = "tibyan.home.v1";

type HomeState = { planet?: Record<string, unknown>; greeted?: Record<string, unknown> };

// Storage can be missing or full (private windows, blocked site data): every access is guarded,
// and the home falls back to its defaults.
function readState(): HomeState {
  try {
    const value = JSON.parse(localStorage.getItem(HOME_STORAGE_KEY) ?? "{}") as unknown;
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? (value as HomeState)
      : {};
  } catch {
    return {};
  }
}

function writeState(state: HomeState): void {
  try {
    localStorage.setItem(HOME_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Not kept: the home starts from its defaults next time.
  }
}

function isPlanet(value: unknown): value is HomePlanet {
  return typeof value === "string" && (HOME_PLANETS as readonly string[]).includes(value);
}

/** The last planet the child travelled to, if any (and if the map still has it). */
export function lastPlanet(childId: string): HomePlanet | undefined {
  const planet = readState().planet?.[childId];
  return isPlanet(planet) ? planet : undefined;
}

/**
 * The planet the rocket is parked by: the last one the child travelled to, Arabic at first (and
 * when the record names a planet the map no longer has, such as Future skills).
 */
export function homePlanet(childId: string): HomePlanet {
  return lastPlanet(childId) ?? "arabic";
}

/** Parks the rocket by a planet, for the next visit. */
export function setHomePlanet(childId: string, planet: HomePlanet): void {
  const state = readState();
  writeState({ ...state, planet: { ...state.planet, [childId]: planet } });
}

/**
 * Whether this is the child's first visit to the Space home on this device (the pet waves and
 * says hi), and marks it as seen.
 */
export function takeFirstVisit(childId: string): boolean {
  const state = readState();
  if (state.greeted?.[childId] === true) return false;
  writeState({ ...state, greeted: { ...state.greeted, [childId]: true } });
  return true;
}
