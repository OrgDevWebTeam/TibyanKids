// The daily planner (BE-04): what a child does today, from fixed rules that a parent can read.
// A pure function: the same inputs always give the same plan, and each item says which rule
// chose it (reasonRule), so "why is this in my child's day?" always has an answer.
import { AYAT } from "../../quran/services/referenceAyat.js";

// Raised whenever a rule changes, so an old plan can be told apart from a new one
export const RULES_VERSION = 4;

export const RULES = Object.freeze({
  RESUME_LESSON: "resume_lesson",
  REVIEW_ERRORS: "review_errors",
  CONTINUE_QURAN: "continue_quran",
  ARABIC_DAY: "arabic_day",
  // Plans made before rules version 4 only: the next Arabic lesson of the content editor
  NEXT_ARABIC: "next_arabic",
});

// The most items in one day, by age band (ADR-0008 §2): a younger child gets a shorter day. The
// items keep their order, so the first rules win. Values proposed, to confirm with Mohammad and Ola.
export const MAX_ITEMS_BY_AGE_BAND = Object.freeze({ "6-8": 2, "9-11": 3, "12-14": 4 });

/** The day of the week of a YYYY-MM-DD day: 0 = Sunday ... 6 = Saturday. */
export const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

const sameAyah = (a, b) => a.surah === b.surah && a.ayah === b.ayah;
const ayahItem = (rule, { surah, ayah }) => ({ kind: "ayah", reasonRule: rule, surah, ayah });
const contentItem = (rule, contentId) => ({ kind: "content", reasonRule: rule, contentId });
const arabicItem = (level) => ({ kind: "arabic", reasonRule: RULES.ARABIC_DAY, level });

/**
 * The ayah to recite next: the one after the last ayah if it was accepted, otherwise the same one
 * again. The first ayah for a child with no attempts. After the last ayah, it stays there.
 */
export function nextAyah(lastAyah, ayat = AYAT) {
  if (!lastAyah) return ayat[0];
  const index = ayat.findIndex((ayah) => sameAyah(ayah, lastAyah));
  if (index === -1) return ayat[0];
  if (lastAyah.decision !== "accepted") return ayat[index];
  return ayat[Math.min(index + 1, ayat.length - 1)];
}

/** The ayah with the most repeated mistakes (all its words together), or null. */
export function ayahToReview(repeatedErrors = []) {
  const totals = new Map();
  for (const mistake of repeatedErrors) {
    const key = `${mistake.surah}:${mistake.ayah}`;
    const total = totals.get(key) ?? { surah: mistake.surah, ayah: mistake.ayah, count: 0 };
    total.count += mistake.count;
    totals.set(key, total);
  }
  // Most mistakes first; on a tie the earlier ayah, so the choice never depends on the order
  const [first] = [...totals.values()].sort(
    (a, b) => b.count - a.count || a.surah - b.surah || a.ayah - b.ayah,
  );
  return first ?? null;
}

/**
 * The plan of one day, in this order, cut to the age band's number of items:
 *   1. resume_lesson   a lesson the child started and has not finished
 *   2. review_errors   on the first day of the week, the ayah with the most repeated mistakes
 *   3. continue_quran  the next ayah (see nextAyah)
 *   4. arabic_day      today's portion of the Arabic planet at the child's level: three new
 *                      letters, five words or five sentences (src/features/arabic/services/arabicDay.js)
 *
 * @param {object} input
 * @param {string} input.date                 YYYY-MM-DD, the family's day
 * @param {"6-8"|"9-11"|"12-14"} input.ageBand  The child's age band
 * @param {number} input.weekStartsOn         0 = Sunday ... 6 = Saturday
 * @param {object|null} input.profile         The learner profile (BE-03): lastAyah, repeatedErrors
 * @param {string|null} input.lessonInProgress  The content id of an unfinished lesson
 * @param {"letters"|"words"|"sentences"|null} input.arabicLevel  The Arabic planet's level, null
 *   before the placement test
 */
export function planDay({
  date,
  ageBand,
  weekStartsOn,
  profile,
  lessonInProgress = null,
  arabicLevel = null,
  ayat = AYAT,
}) {
  const maxItems = MAX_ITEMS_BY_AGE_BAND[ageBand];
  if (!maxItems) throw new TypeError(`Unknown age band: ${ageBand}`);
  const items = [];

  if (lessonInProgress) items.push(contentItem(RULES.RESUME_LESSON, lessonInProgress));

  const next = nextAyah(profile?.lastAyah ?? null, ayat);
  if (weekdayOf(date) === weekStartsOn) {
    const review = ayahToReview(profile?.repeatedErrors);
    // No need to review the ayah the child is reciting today anyway
    if (review && !sameAyah(review, next)) items.push(ayahItem(RULES.REVIEW_ERRORS, review));
  }

  items.push(ayahItem(RULES.CONTINUE_QURAN, next));

  if (arabicLevel) items.push(arabicItem(arabicLevel));

  return { date, rulesVersion: RULES_VERSION, items: items.slice(0, maxItems) };
}
