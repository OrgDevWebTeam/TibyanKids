// The child's next Quran lesson. One surah only, no daily limit, and at the end only what is not finished.

/** Ayat in a lesson when the level has no plan (the user's choice, 2026-12-20). */
export const DEFAULT_AYAT_PER_LESSON = 5;

/** The most ayat a day of a plan can have. */
export const MAX_AYAT_PER_LESSON = 20;

/** Why the child has no lesson now: every ayah of the plan is finished. */
export const PLAN_DONE = "plan_done";

/** Whether it is the same ayah. */
const sameAyah = (a, b) => a.surah === b.surah && a.ayah === b.ayah;

/** The next ayat after the last lesson, inside one surah; null after the last ayah. */
export function nextLesson(ayat, last, size) {
  // When the plan changed and `last` is not in it, it starts again from the first ayah
  const after = last ? ayat.findIndex((ayah) => sameAyah(ayah, last)) : -1;
  const start = after + 1;
  return start < ayat.length ? lessonFrom(ayat, start, size) : null;
}

/** A lesson from this ayah on, inside its surah. */
function lessonFrom(ayat, start, size) {
  const { surah, ayah: fromAyah } = ayat[start];
  let end = start;
  while (end + 1 < ayat.length && end + 1 - start < size && ayat[end + 1].surah === surah) end += 1;
  return { surah, fromAyah, toAyah: ayat[end].ayah };
}

/** The plan's day after `last`; null after the last day, the first one when the plan changed. */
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
