// The content admin's Quran plan for each checker level: a list of days, each a range of ayat of one
// surah, that the child learns a day at a time. Pure rules here; features/quran/models/QuranPlan.js stores the
// plans. Without a plan, a level practises every ayah of the prototype (AYAT), as before plans existed.
import { AYAT } from "./referenceAyat.js";
import { MAX_AYAT_PER_LESSON } from "./quranLessons.js";
import { ayatInSurah } from "./sessionRules.js";

/** The checker levels a plan is for. */
export const RECITATION_LEVELS = Object.freeze(["beginner", "intermediate", "advanced"]);

/** The most days a plan can have. */
export const MAX_PLAN_DAYS = 365;

/**
 * The checker level of a Quran level (0-5), as the web app sends it with each recitation: 0-1
 * beginner, 2-3 intermediate, 4-5 advanced. A child without a level yet is a beginner.
 */
export function recitationLevelFor(level) {
  if (level === undefined || level === null || level <= 1) return "beginner";
  if (level <= 3) return "intermediate";
  return "advanced";
}

/** Why this day cannot be in a plan, or null: its ayat must be the app's, at most a day's worth. */
function dayProblem({ surah, fromAyah, toAyah }) {
  const last = ayatInSurah(surah);
  if (last === 0) return `Surah ${surah} is not in the app yet`;
  if (fromAyah > toAyah) return "The first ayah must come before the last";
  if (toAyah > last) return `Surah ${surah} has ${last} ayat`;
  if (toAyah - fromAyah + 1 > MAX_AYAT_PER_LESSON) {
    return `A day has at most ${MAX_AYAT_PER_LESSON} ayat`;
  }
  return null;
}

/** Why these days cannot be the plan, or null: each day must be right, and no ayah comes twice. */
export function planProblem(days) {
  const seen = new Set();
  for (const [index, day] of days.entries()) {
    const problem = dayProblem(day);
    if (problem) return `Day ${index + 1}: ${problem}`;
    for (let ayah = day.fromAyah; ayah <= day.toAyah; ayah += 1) {
      const key = `${day.surah}:${ayah}`;
      if (seen.has(key)) return `Day ${index + 1}: ayah ${key} is already in the plan`;
      seen.add(key);
    }
  }
  return null;
}

const inDay = (day, { surah, ayah }) =>
  surah === day.surah && ayah >= day.fromAyah && ayah <= day.toAyah;

/** The ayat a child practises under this plan, day after day: all the prototype's without one. */
export const planAyat = (plan) =>
  plan ? plan.days.flatMap((day) => AYAT.filter((ayah) => inDay(day, ayah))) : AYAT;

/** The plan as the API shows it; `days` is null where the level has none. */
export const showPlan = (level, plan) => ({
  level,
  days: plan ? plan.days.map(({ surah, fromAyah, toAyah }) => ({ surah, fromAyah, toAyah })) : null,
  updatedAt: plan?.updatedAt ?? null,
});
