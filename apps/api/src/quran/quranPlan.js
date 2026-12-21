// The content admin's Quran plan for each checker level: one surah, or a range of its ayat. Pure
// rules here; Models/QuranPlan.js stores the plans. Without a plan, a level practises every ayah
// of the prototype (AYAT), as before plans existed.
import { AYAT } from "./referenceAyat.js";
import { lessonSize } from "./quranLessons.js";
import { ayatInSurah } from "./sessionRules.js";

/** The checker levels a plan is for. */
export const RECITATION_LEVELS = Object.freeze(["beginner", "intermediate", "advanced"]);

/**
 * The checker level of a Quran level (0-5), as the web app sends it with each recitation: 0-1
 * beginner, 2-3 intermediate, 4-5 advanced. A child without a level yet is a beginner.
 */
export function recitationLevelFor(level) {
  if (level === undefined || level === null || level <= 1) return "beginner";
  if (level <= 3) return "intermediate";
  return "advanced";
}

/** Why this plan cannot be saved, or null: the ayat must be the prototype's, in order. */
export function planProblem({ surah, fromAyah, toAyah }) {
  const last = ayatInSurah(surah);
  if (last === 0) return "This surah is not in the app yet";
  if (fromAyah > toAyah) return "The first ayah must come before the last";
  if (toAyah > last) return `This surah has ${last} ayat`;
  return null;
}

/** The ayat a child practises under this plan, in order: all the prototype's without one. */
export const planAyat = (plan) =>
  plan
    ? AYAT.filter(
        ({ surah, ayah }) => surah === plan.surah && ayah >= plan.fromAyah && ayah <= plan.toAyah,
      )
    : AYAT;

/** The plan as the API shows it. */
export const showPlan = (level, plan) => ({
  level,
  surah: plan?.surah ?? null,
  fromAyah: plan?.fromAyah ?? null,
  toAyah: plan?.toAyah ?? null,
  ayatPerLesson: lessonSize(plan),
  updatedAt: plan?.updatedAt ?? null,
});
