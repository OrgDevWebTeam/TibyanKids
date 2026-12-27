/** The levels, by name, in order (docs/contracts/child-level.md). */
export const LEVEL_NAMES = ["beginner", "intermediate", "advanced"] as const;
export type LevelName = (typeof LEVEL_NAMES)[number];
