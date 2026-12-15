import { type ApiResult, apiRequest } from "@/lib/api/client";

// What the child earned (FR-GAM-001, docs/contracts/rewards.md): the API works everything out and
// the app only shows it. The child's own login may read it too.

/** Only what the Child World's bars show. */
export type Rewards = {
  /** All the XP so far: it never goes down. */
  xp: number;
  /** From 1. */
  level: number;
  /** Days in a row, up to yesterday until the child does something today. */
  streak: number;
};

/** The child's XP, level and streak (GET /api/v1/children/:id/rewards). */
export async function getRewards(token: string, childId: string): Promise<ApiResult<Rewards>> {
  const result = await apiRequest<{
    rewards: { xp: { total: number }; level: { number: number }; streak: { current: number } };
  }>(`/api/v1/children/${encodeURIComponent(childId)}/rewards`, { token });
  if (!result.ok) return result;
  const { xp, level, streak } = result.data.rewards;
  return { ok: true, data: { xp: xp.total, level: level.number, streak: streak.current } };
}
