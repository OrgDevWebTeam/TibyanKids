// The levels' names. Older content has a number: 1 is beginner, 2-3 intermediate, 4-5 advanced.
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
