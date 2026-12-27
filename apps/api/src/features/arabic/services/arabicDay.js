// The Arabic planet's day: the child's level, and what they learn today. Pure rules, so they are
// easy to test; arabicController.js reads the attempts they need.
//
// The stage comes from the child's one level (src/features/progress/services/arabicStage.js): beginner letters,
// intermediate words, advanced sentences. The planet brings the next few items in
// the content admin's order (arabicOrder.js), in small sets. There is no daily limit: once a set is
// finished the next one opens, up to the level's last item (Mohammad, 2026-12-26). The day's task
// (the planner) is one set: the first with items not finished before today. A letter is finished once it is traced; a word once it is read right or read three times (then the child moves on, and a
// teacher checks the last reading while recordings are kept: arabicReviews.js).

/** The stages, from the first. */
export const ARABIC_STAGES_IN_ORDER = Object.freeze(["letters", "words", "sentences"]);

/**
 * The stage of an Arabic level (Child.arabicLevel); null before placement. What the child learns
 * today follows their one level: src/features/progress/services/arabicStage.js.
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

/** How many items a set has, at each level. A day's task is one set; the planet goes on after it. */
export const PER_DAY = Object.freeze({ letters: 3, words: 5, sentences: 5 });

/** The planet's set now, whole: the first with an item not finished yet. Empty once all are. */
export const nextSet = (sets, finished) =>
  sets.find((codes) => codes.some((itemCode) => !finished.has(itemCode))) ?? [];

/**
 * The day's task: the items of the first day that has items not finished before today, without
 * the finished ones. Empty when every item was finished before today.
 */
export function itemsOfTheDay(days, finishedBefore) {
  const day = days.find((codes) => codes.some((itemCode) => !finishedBefore.has(itemCode)));
  return (day ?? []).filter((itemCode) => !finishedBefore.has(itemCode));
}
