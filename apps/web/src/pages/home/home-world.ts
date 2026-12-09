import { type PlanetName } from "@/features/placement/planet-art";
import { type PlanRow } from "@/features/today/plan-rows";

// The Space home (Figma "Child World · 6–8", section "5· Revised home space"): the five planets
// on their orbit, the rocket parked on the child's home planet and the pet in its ship. Pure parts
// and the little the home keeps on this device, so they are easy to test.

/**
 * The planets in the frames' places, clockwise from the bottom of the orbit, 72° apart: Arabic
 * (the default home planet, in front), Manners, Faith, Quran and Future skills.
 */
export const HOME_PLANETS: readonly PlanetName[] = [
  "arabic",
  "manners",
  "faith",
  "quran",
  "future",
];

/** Each planet's colour (world/planet/*): its glow, its dot, and its ring when selected. */
export const PLANET_COLOR: Record<PlanetName, string> = {
  arabic: "#ffc53d",
  manners: "#ff7a59",
  faith: "#ff8ad8",
  quran: "#7c5cff",
  future: "#71e3ab",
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
 * The planet a mission belongs to: an ayah is the Quran's, a lesson its domain's. A lesson with
 * no known domain belongs to no planet (it stays in the missions sheet).
 */
export function missionPlanet(row: PlanRow): PlanetName | undefined {
  if (row.kind === "ayah") return "quran";
  return row.domain ? DOMAIN_PLANET[row.domain] : undefined;
}

/** Today's missions of one planet, in the plan's order. */
export function planetMissions(rows: readonly PlanRow[], planet: PlanetName): PlanRow[] {
  return rows.filter((row) => missionPlanet(row) === planet);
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

function isPlanet(value: unknown): value is PlanetName {
  return typeof value === "string" && (HOME_PLANETS as readonly string[]).includes(value);
}

/** The planet the rocket is parked on: the last one the child flew to, Arabic at first. */
export function homePlanet(childId: string): PlanetName {
  const planet = readState().planet?.[childId];
  return isPlanet(planet) ? planet : "arabic";
}

/** Parks the rocket on a planet, for the next visit. */
export function setHomePlanet(childId: string, planet: PlanetName): void {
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
