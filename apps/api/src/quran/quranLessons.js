// The Quran lesson of the day (one a day, at every level): a few ayat of the content admin's plan,
// or of every ayah of the prototype when the level has no plan. Pure rules here; the lessons are
// stored in Models/QuranLesson.js and read in src/quran/childLesson.js.
//
// A lesson never crosses into another surah, so one session recites it. The child can finish an
// unfinished lesson later, but a finished one is not done again until the next day, unless the
// teacher asks for it again (a repeat). After the plan's last ayah there is no next lesson: the
// teacher confirms the level-up, or asks for a lesson again.

/** Ayat in a lesson when the plan does not say (the user's choice, 2026-12-20). */
export const DEFAULT_AYAT_PER_LESSON = 5;

/** The most ayat a plan's lesson can have: the longest surah of the prototype is 7 ayat. */
export const MAX_AYAT_PER_LESSON = 20;

/** Why the child has no lesson now. */
export const NO_LESSON = Object.freeze({
  done: "lesson_done",
  planDone: "plan_done",
});

const sameAyah = (a, b) => a.surah === b.surah && a.ayah === b.ayah;

/**
 * The lesson after `last` (the last finished lesson's surah and last ayah, or null): the next
 * `size` ayat of `ayat` (in order), stopping at the end of a surah. Null after the last ayah.
 * A `last` that is not in `ayat` (the plan changed) starts again from the first ayah.
 */
export function nextLesson(ayat, last, size) {
  const after = last ? ayat.findIndex((ayah) => sameAyah(ayah, last)) : -1;
  const start = after + 1;
  return start < ayat.length ? lessonFrom(ayat, start, size) : null;
}

function lessonFrom(ayat, start, size) {
  const { surah, ayah: fromAyah } = ayat[start];
  let end = start;
  while (end + 1 < ayat.length && end + 1 - start < size && ayat[end + 1].surah === surah) end += 1;
  return { surah, fromAyah, toAyah: ayat[end].ayah };
}

/** The ayat in a lesson of this plan: its own number, or the default. */
export const lessonSize = (plan) => plan?.ayatPerLesson ?? DEFAULT_AYAT_PER_LESSON;
