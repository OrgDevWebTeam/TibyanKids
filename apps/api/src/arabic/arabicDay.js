// The Arabic planet's day: the child's level, and what they learn today. Pure rules, so they are
// easy to test; arabicController.js reads the attempts they need.
//
// The level comes from the child's Arabic level (0 to 5, from the placement test), the same way the
// Quran planet maps its level: 0-1 letters, 2-3 words, 4-5 sentences. The weekly exam may set it
// later. Each day brings a few new items, in the order of the content file: the first ones the
// child has not finished before today. Items finished today stay in today's set, so the set does
// not change during the day, and new items come only the next day. A letter is finished once it is
// traced; a word once it is read right or read three times (then the child moves on, and a
// teacher checks the last reading while recordings are kept: arabicReviews.js).

/** The Arabic level a child learns at, from their placement level; null before placement. */
export function arabicLevelFor(level) {
  if (level === undefined || level === null) return null;
  if (level <= 1) return "letters";
  if (level <= 3) return "words";
  return "sentences";
}

/** How many readings of a word (or a sentence) before the child moves on. */
export const TRIES = 3;

/** A reading the teacher could not judge is not the child's try: the item can be read again. */
export const COUNTED = Object.freeze({ teacherDecision: { $ne: "poor_audio" } });

/** A word (or a sentence) is finished once it was read right, or read TRIES times. */
export const isFinished = ({ accepted, tries }) => accepted || tries >= TRIES;

/** How many new items a day, at each level. */
export const PER_DAY = Object.freeze({ letters: 3, words: 5, sentences: 5 });

/**
 * Today's items: the first `count` items (by code, in the file's order) that were not finished
 * before today. Empty when every item was finished before today.
 */
export function itemsOfTheDay(codes, finishedBefore, count) {
  return codes.filter((itemCode) => !finishedBefore.has(itemCode)).slice(0, count);
}
