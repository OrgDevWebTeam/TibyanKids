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
  /** The level's XP bar: the XP of its tasks done, of all of them (the admins set them). */
  levelXp: number;
  levelXpNeeded: number;
  /** The bar is full and the move waits for the teacher's Quran and Arabic level-ups. */
  levelWaiting: boolean;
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

/** The share of the level done, from 0 to 1; an empty level shows an empty bar. */
export function levelShare({
  levelXp,
  levelXpNeeded,
}: Pick<Rewards, "levelXp" | "levelXpNeeded">): number {
  return levelXpNeeded > 0 ? Math.min(1, levelXp / levelXpNeeded) : 0;
}

/** A level's name from the API; anything else reads as the first level. */
export function levelNamed(name: string): LevelName {
  return LEVEL_NAMES.find((level) => level === name) ?? "beginner";
}

/** 1, 2 or 3: the level's place, which the XP bar's badge shows. */
export const levelOrder = (level: LevelName): number => LEVEL_NAMES.indexOf(level) + 1;

/** The child's XP, level and streak (GET /api/v1/children/:id/rewards). */
export async function getRewards(token: string, childId: string): Promise<ApiResult<Rewards>> {
  const result = await apiRequest<{
    rewards: {
      xp: { total: number; today: number };
      level: { name: string; xp?: number; xpNeeded?: number; waitingForTeacher?: boolean };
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
      levelXp: level.xp ?? 0,
      levelXpNeeded: level.xpNeeded ?? 0,
      levelWaiting: level.waitingForTeacher ?? false,
      streak: streak.current,
      best: streak.longest,
      activeToday: streak.activeToday,
      xpToday: xp.today,
      week: week ?? [],
    },
  };
}
