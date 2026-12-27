// The levels of the lessons, the stories and the child (Osama, 17/12): Qusai's three checker
// levels, the names the Quran planet uses (src/features/quran/services/quranPlan.js), never numbers. Lessons saved
// before 17/12 have a number from 1 to 5, read like the placement levels: 1 beginner,
// 2-3 intermediate, 4-5 advanced (scripts/migrate-content-levels.js changes them in the database).
import { RECITATION_LEVELS, recitationLevelFor } from "../../quran/services/quranPlan.js";

export const LEVELS = RECITATION_LEVELS;

/** A level's name; an older number (1 to 5) becomes its name. Anything else is left for validation. */
export function levelName(value) {
  const number = typeof value === "string" && /^[1-5]$/.test(value) ? Number(value) : value;
  return Number.isInteger(number) && number >= 1 && number <= 5
    ? recitationLevelFor(number)
    : value;
}

/** 0, 1 or 2; -1 for anything that is not a level. */
export const levelIndex = (name) => LEVELS.indexOf(name);
