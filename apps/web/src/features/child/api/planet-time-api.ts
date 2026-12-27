import { type ApiResult, apiRequest } from "@/shared/api/client";

// The minutes a day the family's plan gives on each planet (docs/contracts/admin-plans.md, "Limits").

export type TimedPlanet = "quran" | "arabic" | "faith" | "character" | "story";
export type PlanetTime = { limitMinutes: number | null; usedSeconds: number; over: boolean };

const timePath = (childId: string, planet: TimedPlanet) =>
  `/api/v1/children/${encodeURIComponent(childId)}/planet-time/${planet}`;

/** Why a planet is closed: today's time is used up, or the family's plan does not have it. */
export type Closed = "today" | "plan";
export const closedBy = ({ limitMinutes, over }: PlanetTime): Closed | undefined =>
  over === true ? (limitMinutes === 0 ? "plan" : "today") : undefined;

/** Seconds left today. null: the plan has no limit. undefined: not known yet. */
export const secondsLeftOf = (time: PlanetTime | undefined): number | null | undefined =>
  time &&
  (time.limitMinutes === null ? null : Math.max(0, time.limitMinutes * 60 - time.usedSeconds));

/** Today's time on the planet; undefined when the answer failed, which closes nothing. */
export async function getPlanetTime(token: string, childId: string, planet: TimedPlanet) {
  const result = await apiRequest<PlanetTime>(timePath(childId, planet), { token });
  return result.ok ? result.data : undefined;
}

/**
 * The child is on the planet now: the API adds the time since the last call. `arrived`: they came to
 * it just now, so the time they were away is not added.
 */
export const onPlanet = (
  token: string,
  childId: string,
  planet: TimedPlanet,
  arrived = false,
): Promise<ApiResult<PlanetTime>> =>
  apiRequest<PlanetTime>(timePath(childId, planet), { method: "POST", token, body: { arrived } });
