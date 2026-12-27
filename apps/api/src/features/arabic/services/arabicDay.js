// The Arabic planet's day: the level's next few items. No daily limit: a finished set opens the next.

/** The stages, from the first. */
export const ARABIC_STAGES_IN_ORDER = Object.freeze(["letters", "words", "sentences"]);

/** What an Arabic level teaches: letters, words or sentences; null before the placement test. */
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

/** The first day that has items not finished before today, without the finished ones. */
export function itemsOfTheDay(days, finishedBefore) {
  const day = days.find((codes) => codes.some((itemCode) => !finishedBefore.has(itemCode)));
  return (day ?? []).filter((itemCode) => !finishedBefore.has(itemCode));
}
