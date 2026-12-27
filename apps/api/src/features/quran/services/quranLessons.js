// The child's Quran lesson: the next day of the content admin's plan, or a few ayat of every ayah of the prototype when the level has no plan. Pure rules here; the lessons are
// stored in features/quran/models/QuranLesson.js and read in src/features/quran/services/childLesson.js.
//
// A lesson never crosses into another surah, so one session recites it. The child can finish an
// unfinished lesson later. There is no daily limit: the next lesson opens as soon as one is finished
// (Mohammad, 2026-12-26). After the plan's last ayah, only the ayat not finished come again: those
// the teacher marked wrong, and those the content admin added since. Then there is no lesson: the
// teacher confirms the level-up.

/** Ayat in a lesson when the level has no plan (the user's choice, 2026-12-20). */
export const DEFAULT_AYAT_PER_LESSON = 5;

/** The most ayat a day of a plan can have. */
export const MAX_AYAT_PER_LESSON = 20;

/** Why the child has no lesson now: every ayah of the plan is finished. */
export const PLAN_DONE = "plan_done";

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

/**
 * The day of a plan after `last` (as in nextLesson): the day after the one holding that ayah. Null
 * after the last day. A `last` in none of the days (the plan changed) starts again from the first.
 */
export function nextPlanDay(days, last) {
  const at = last
    ? days.findIndex(
        (day) => day.surah === last.surah && last.ayah >= day.fromAyah && last.ayah <= day.toAyah,
      )
    : -1;
  const day = days[at + 1];
  return day ? { surah: day.surah, fromAyah: day.fromAyah, toAyah: day.toAyah } : null;
}

/** A range of ayat split into days of `size` ayat, as plans were before they had days. */
export function daysOf(ayat, size) {
  const days = [];
  for (let next = nextLesson(ayat, null, size); next;) {
    days.push(next);
    next = nextLesson(ayat, { surah: next.surah, ayah: next.toAyah }, size);
  }
  return days;
}
