import { type ApiResult, apiRequest } from "@/lib/api/client";

// The minutes a day the family's plan gives on each planet (docs/contracts/admin-plans.md, "Limits").

export type TimedPlanet = "quran" | "arabic" | "faith" | "character" | "story";
export type PlanetTime = { limitMinutes: number | null; usedSeconds: number; over: boolean };

const timePath = (childId: string, planet: TimedPlanet) =>
  `/api/v1/children/${encodeURIComponent(childId)}/planet-time/${planet}`;

/** Why a planet is closed: today's time is used up, or the family's plan does not have it. */
export type Closed = "today" | "plan";
export const closedBy = ({ limitMinutes, over }: PlanetTime): Closed | undefined =>
  over === true ? (limitMinutes === 0 ? "plan" : "today") : undefined;

/** Why the planet is closed, if it is. An answer that failed closes nothing. */
export async function isTimeUp(token: string, childId: string, planet: TimedPlanet) {
  const result = await apiRequest<PlanetTime>(timePath(childId, planet), { token });
  return result.ok ? closedBy(result.data) : undefined;
}

/** The child is on the planet now: the API adds the time since the last call. */
export const onPlanet = (
  token: string,
  childId: string,
  planet: TimedPlanet,
): Promise<ApiResult<PlanetTime>> =>
  apiRequest<PlanetTime>(timePath(childId, planet), { method: "POST", token });
