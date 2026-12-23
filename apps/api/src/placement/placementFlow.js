// The rules of the placement test (docs/ai/placement-test-design.md §3 to §6). Pure functions: no
// database, no AI call, no clock. placementController.js saves what they say.
//
// A test is the list of what was asked so far, in order ("asked"). Each entry has its `item`
// (placementItems.js) and what came of it:
//   { item, done, correct }                                     a question with choices
//   { item, done, reads, decision, wordErrors, haraka, qalqala }  something read aloud
// `decision` is "accepted", "error", "uncertain" or "unreadable".

/** The track levels a placement gives, as Child.arabicLevel and Child.quranLevel keep them. */
export const PLACED = Object.freeze({ beginner: 0, intermediate: 2, advanced: 4 });

/** One item is read aloud this many times at most. */
export const MAX_READS = 2;

/** How long one reading may take; after it, the reading counts as unreadable. */
export const READ_SECONDS = Object.freeze({ read_word: 30, read_ayah: 60 });

/** From this share of the words on, word errors mean beginner. */
export const BEGINNER_ERRORS = 1 / 4;

/** A haraka finding this sure is a mistake (the AI service's HARAKA_STOP, policy v4). */
export const SURE_HARAKA = 0.98;

// The words of an ayah the checker heard missing or different. An added word stays out, because
// the policy has not approved it (services/ai/app/policy.py, NOT_YET_APPROVED).
const WORD_ERRORS = new Set(["ERR_MEM_OMISSION", "ERR_MEM_SUBSTITUTION"]);

/** The circle points of each question answered right. */
const POINTS = Object.freeze({
  arabic: { letters: 1, words: 2, total: 5 },
  quran: { easy: 1, hard: 2, total: 3 },
});

const inStep = (asked, step) => asked.filter(({ item }) => item.step === step);
const pick = (list, random) => list[Math.floor(random() * list.length)] ?? null;
// By its code: the bank a test reads may be another copy of the same items (placementBank.js)
const wasAsked = (asked, item) => asked.some((entry) => entry.item.code === item.code);

/** The items in another order: for a question's choices, so no two children see the same one. */
export function shuffled(list, random) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// --- What comes next (§3) -------------------------------------------------------------------------

function nextArabic(asked, items, random) {
  const left = (step) => items.filter((item) => item.step === step && !wasAsked(asked, item));

  const letters = inStep(asked, "letters");
  if (!letters.some(({ correct }) => correct)) {
    // Two wrong easy items end the Arabic part
    return letters.length < 2 ? pick(left("letters"), random) : null;
  }

  const words = inStep(asked, "words");
  if (words.length < 2) return pick(left("words"), random);

  // Reading a word can change the level only when exactly one of the two was right
  if (words.filter(({ correct }) => correct).length !== 1) return null;
  const reading = inStep(asked, "reading");
  if (reading.some(({ decision }) => decision === "accepted")) return null;
  // At most two words, not counting one whose audio was unreadable, which the spare replaces
  if (reading.filter(({ decision }) => decision !== "unreadable").length >= 2) return null;
  const spare = left("reading").find(({ difficulty }) => difficulty === "spare");
  if (reading.at(-1)?.decision === "unreadable" && spare) return spare;
  return left("reading").find(({ difficulty }) => difficulty !== "spare") ?? null;
}

function nextQuran(asked, { items, passages }, firstAyahOnly, random) {
  const circle = inStep(asked, "quran_circle");
  const left = (difficulty) =>
    items.filter(
      (item) =>
        item.step === "quran_circle" && item.difficulty === difficulty && !wasAsked(circle, item),
    );
  const easy = circle.filter(({ item }) => item.difficulty === "easy");
  const easyRight = easy.some(({ correct }) => correct);
  const read = inStep(asked, "passage");

  if (!read.length) {
    if (!easyRight && easy.length < 2) {
      const item = pick(left("easy"), random);
      if (item) return item;
    }
    // Two wrong easy items leave out the hard one only: the passage is still read
    if (easyRight && circle.length === easy.length) {
      const item = pick(left("hard"), random);
      if (item) return item;
    }
    return pick(passages, random)?.ayat[0] ?? null;
  }
  if (firstAyahOnly) return null;
  return read[0].item.passage.ayat[read.length] ?? null;
}

/**
 * The next item of a test, or null when it is over. An open item is given back as it is, so a child
 * who left goes on from it.
 * state: { track, asked, firstAyahOnly }. bank: { items, passages }, only what can be shown.
 * random: a number from 0 up to 1, like Math.random.
 */
export function nextItem({ track, asked, firstAyahOnly = false }, bank, random) {
  const open = asked.find(({ done }) => !done);
  if (open) return open.item;
  return track === "arabic"
    ? nextArabic(asked, bank.items, random)
    : nextQuran(asked, bank, firstAyahOnly, random);
}

// --- What one reading says ------------------------------------------------------------------------

/**
 * What is kept of one AI outcome (src/ai/aiClient.js): the decision and the counts, never what the
 * child said. null stands for a reading whose time ran out.
 */
export function readOutcome(outcome) {
  if (!outcome || outcome.kind === "record_again" || outcome.result.quality !== "ok") {
    return { decision: "unreadable" };
  }
  const { decision, findings } = outcome.result;
  const words = findings.filter(({ code }) => WORD_ERRORS.has(code));
  return {
    decision,
    wordErrors: new Set(words.map(({ wordIndex }) => wordIndex)).size,
    haraka: findings.some(
      ({ code, confidence }) => code === "ERR_PRON_HARAKA" && confidence >= SURE_HARAKA,
    ),
    qalqala: findings.some(({ code }) => code === "ERR_TAJ_QALQALA_OMIT"),
  };
}

/**
 * The entry after one more reading. Unreadable audio is read again, and so is an ayah the checker
 * was not sure of, up to MAX_READS. A word that was not accepted is not read again: another word
 * follows (nextItem).
 */
export function afterReading(entry, read) {
  const reads = (entry.reads ?? 0) + 1;
  const again =
    read.decision === "unreadable" ||
    (read.decision === "uncertain" && entry.item.kind === "read_ayah");
  return { ...entry, ...read, reads, done: !again || reads >= MAX_READS };
}

// --- The levels (§4, §5) --------------------------------------------------------------------------

/** The Arabic level: the first step the child does not pass. Reading aloud only raises it. */
export function arabicLevel(asked) {
  if (!inStep(asked, "letters").some(({ correct }) => correct)) return PLACED.beginner;
  const right = inStep(asked, "words").filter(({ correct }) => correct).length;
  const accepted = inStep(asked, "reading").some(({ decision }) => decision === "accepted");
  return right >= 2 || (right === 1 && accepted) ? PLACED.advanced : PLACED.intermediate;
}

/**
 * The Quran level from the passage, as { level, provisional }. Only the ayat the checker was sure of
 * count. With fewer than half of those the child was asked to read, the reading says nothing, so the
 * circle questions give a provisional level, never advanced.
 */
export function quranLevel(asked) {
  const ayat = inStep(asked, "passage");
  const counted = ayat.filter(({ decision }) => decision === "accepted" || decision === "error");
  if (!counted.length || counted.length * 2 < ayat.length) {
    const easyRight = inStep(asked, "quran_circle").some(
      ({ item, correct }) => item.difficulty === "easy" && correct,
    );
    return { level: easyRight ? PLACED.intermediate : PLACED.beginner, provisional: true };
  }

  const sum = (value) => counted.reduce((total, entry) => total + value(entry), 0);
  const errors = sum(({ wordErrors }) => wordErrors ?? 0);
  const words = sum(({ item }) => item.words);
  let level = PLACED.advanced;
  if (errors >= words * BEGINNER_ERRORS) level = PLACED.beginner;
  else if (errors > 0 || counted.some(({ haraka }) => haraka)) level = PLACED.intermediate;
  return { level, provisional: false };
}

/** The circle questions' points as a share of all the track's points, 0 to 100. Never shown. */
export function circleScore(track, asked) {
  const points = POINTS[track];
  const earned = asked.reduce(
    (sum, { item, correct }) =>
      sum + (correct ? (points[item.step] ?? points[item.difficulty] ?? 0) : 0),
    0,
  );
  return Math.round((earned / points.total) * 100);
}
