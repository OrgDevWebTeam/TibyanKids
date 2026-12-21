// The Arabic planet's day: the child's level, and what they learn today. Pure rules, so they are
// easy to test; arabicController.js reads the attempts they need.
//
// The stage comes from the child's one level (src/learner/arabicStage.js): beginner letters,
// intermediate words, advanced sentences. Each day brings a few new items, in the order of the content file: the first ones the
// child has not finished before today. Items finished today stay in today's set, so the set does
// not change during the day, and new items come only the next day. A letter is finished once it is
// traced; a word once it is read right or read three times (then the child moves on, and a
// teacher checks the last reading while recordings are kept: arabicReviews.js).

/** The stages, from the first. */
export const ARABIC_STAGES_IN_ORDER = Object.freeze(["letters", "words", "sentences"]);

/**
 * The stage of an Arabic level (Child.arabicLevel); null before placement. What the child learns
 * today follows their one level: src/learner/arabicStage.js.
 */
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
