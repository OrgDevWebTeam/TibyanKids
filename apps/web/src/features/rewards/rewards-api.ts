import { type ApiResult, apiRequest } from "@/lib/api/client";

// What the child earned (FR-GAM-001, docs/contracts/rewards.md): the API works everything out and
// the app only shows it. The child's own login may read it too.

/** The levels, by name, in order (docs/contracts/child-level.md). */
export const LEVEL_NAMES = ["beginner", "intermediate", "advanced"] as const;
export type LevelName = (typeof LEVEL_NAMES)[number];

/** One of the last 7 days. */
export type RewardDay = { date: string; active: boolean };

/** What the Child World's bars and the streak celebration show. */
export type Rewards = {
  /** All the XP so far: it never goes down. */
  xp: number;
  /** The child's level on every planet (docs/contracts/child-level.md). */
  level: LevelName;
  /** Days in a row, up to yesterday until the child finishes a task today. */
  streak: number;
  /** The longest streak so far. */
  best: number;
  /** A task was finished today: the streak shows then, never on opening the app. */
  activeToday: boolean;
  /** The XP of today. */
  xpToday: number;
  /** The last 7 days, oldest first; the last one is today. */
  week: RewardDay[];
};

/** A level's name from the API; anything else reads as the first level. */
export function levelNamed(name: string): LevelName {
  return LEVEL_NAMES.find((level) => level === name) ?? "beginner";
}

/** The child's XP, level and streak (GET /api/v1/children/:id/rewards). */
export async function getRewards(token: string, childId: string): Promise<ApiResult<Rewards>> {
  const result = await apiRequest<{
    rewards: {
      xp: { total: number; today: number };
      level: { name: string };
      streak: { current: number; longest: number; activeToday: boolean };
      week?: RewardDay[];
    };
  }>(`/api/v1/children/${encodeURIComponent(childId)}/rewards`, { token });
  if (!result.ok) return result;
  const { xp, level, streak, week } = result.data.rewards;
  return {
    ok: true,
    data: {
      xp: xp.total,
      level: levelNamed(level.name),
      streak: streak.current,
      best: streak.longest,
      activeToday: streak.activeToday,
      xpToday: xp.today,
      week: week ?? [],
    },
  };
}
