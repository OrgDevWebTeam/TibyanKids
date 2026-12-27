// The name of the child's one level (rules in childLevel.js).
import { LEVELS, levelIndex } from "../../content/services/contentLevels.js";
import { recitationLevelFor } from "../../quran/services/quranPlan.js";

/** The Arabic stage of each level. */
export const ARABIC_STAGE = Object.freeze({
  beginner: "letters",
  intermediate: "words",
  advanced: "sentences",
});

/** A track's level (0 to 5) by name, or null before its placement test. */
export const trackLevel = (level) => (Number.isInteger(level) ? recitationLevelFor(level) : null);

/** The first level from the placement tests, or null before either test. */
export function startingLevel({ quranLevel, arabicLevel }) {
  const placed = [quranLevel, arabicLevel].map(trackLevel).filter(Boolean);
  if (!placed.length) return null;
  return LEVELS[Math.min(...placed.map(levelIndex))];
}

/** The level the child is at: the saved one, or the first one from the tests. */
export const assignedLevel = (child) => child.level ?? startingLevel(child);

// Beginner content remains available before placement without assigning it on a read.
export const levelOf = (child) => assignedLevel(child) ?? LEVELS[0];
