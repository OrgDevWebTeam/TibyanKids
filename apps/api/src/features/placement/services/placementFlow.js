// The rules of the placement test (docs/ai/placement-test-design.md §3 to §6). Pure functions: no
// database, no AI call, no clock. placementController.js saves what they say.
//
// A test is the list of what was asked so far, in order ("asked"). Each entry has its `item`
// (placementItems.js) and what came of it:
//   { item, done, correct }                                     a question with choices
//   { item, done, reads, decision, wordErrors, haraka, qalqala }  something read aloud
// `decision` is "accepted", "error", "uncertain" or "unreadable". Something read aloud also keeps
// its unclear recordings: { unclear, timeouts, aiFailures, lastReason }, codes and counts only.

/** The track levels a placement gives, as Child.arabicLevel and Child.quranLevel keep them. */
export const PLACED = Object.freeze({ beginner: 0, intermediate: 2, advanced: 4 });

/** One item is read aloud this many times at most, counting only the readings that were heard. */
export const MAX_READS = 2;

/**
 * How long one reading may take. When it runs out the app sends what it recorded; the ayah's time
 * stays under the AI service's 60 seconds for one recording (MAX_RECORDING_SECONDS), so a full
 * recording is still checked.
 */
export const READ_SECONDS = Object.freeze({ read_word: 30, read_ayah: 55 });

/**
 * Why a recording was not a reading (docs/contracts/child-dashboard.md). It is not counted, and
 * the same item stays open. silent, too_short, too_noisy and too_long come from the AI service's
 * quality gate; empty and unreadable from audio it could not read; timed_out is a time that ran out
 * with nothing recorded; ai_unavailable is the AI service down, slow or wrong; no_microphone closes
 * an item the child went on from without the microphone.
 */
export const UNCLEAR_REASONS = Object.freeze([
  "silent",
  "too_short",
  "empty",
  "unreadable",
  "too_noisy",
  "too_long",
  "timed_out",
  "ai_unavailable",
  "no_microphone",
]);

/** After this many unclear recordings of one item, the child may go on without the microphone. */
export const UNCLEAR_BEFORE_WITHOUT_MIC = 3;

/** This many times out with nothing recorded close the item as not heard (an older app's loop). */
export const MAX_TIMEOUTS = 6;

/** This many failures of the AI service on one item close it, so the child never waits for it. */
export const MAX_AI_FAILURES = 2;

// The AI service's codes for audio it could not read (src/shared/clients/aiClient.js, AUDIO_ERROR_CODES)
const AUDIO_ERROR_REASONS = Object.freeze({
  EMPTY_AUDIO: "empty",
  DECODE_FAILED: "unreadable",
  DECODE_TIMEOUT: "unreadable",
});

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
// The first one the child may get, in the content admin's order (the bank's, from its release):
// every child gets the same questions in each step (Mousa, 2026-12-27; it was a random one)
const first = (list) => list[0] ?? null;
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

function nextArabic(asked, items) {
  const left = (step) => items.filter((item) => item.step === step && !wasAsked(asked, item));

  const letters = inStep(asked, "letters");
  if (!letters.some(({ correct }) => correct)) {
    // Two wrong easy items end the Arabic part
    return letters.length < 2 ? first(left("letters")) : null;
  }

  const words = inStep(asked, "words");
  if (words.length < 2) return first(left("words"));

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

function nextQuran(asked, { items, passages }, firstAyahOnly) {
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
      const item = first(left("easy"));
      if (item) return item;
    }
    // Two wrong easy items leave out the hard one only: the passage is still read
    if (easyRight && circle.length === easy.length) {
      const item = first(left("hard"));
      if (item) return item;
    }
    return first(passages)?.ayat[0] ?? null;
  }
  if (firstAyahOnly) return null;
  return read[0].item.passage.ayat[read.length] ?? null;
}

/**
 * The next item of a test, or null when it is over. An open item is given back as it is, so a child
 * who left goes on from it.
 * state: { track, asked, firstAyahOnly }. bank: { items, passages }, only what can be shown.
 */
export function nextItem({ track, asked, firstAyahOnly = false }, bank) {
  const open = asked.find(({ done }) => !done);
  if (open) return open.item;
  return track === "arabic" ? nextArabic(asked, bank.items) : nextQuran(asked, bank, firstAyahOnly);
}

// --- What one reading says ------------------------------------------------------------------------

/**
 * What is kept of one AI outcome (src/shared/clients/aiClient.js): the decision and the counts, never what the
 * child said; or, for a recording that was not a reading, only why ({ unclear }), or that the AI
 * service failed ({ aiFailed }).
 */
export function readOutcome(outcome) {
  if (outcome.kind === "record_again") {
    return { unclear: AUDIO_ERROR_REASONS[outcome.code] ?? "unreadable" };
  }
  if (outcome.kind === "fallback") return { aiFailed: true };
  const { decision, quality, findings } = outcome.result;
  if (quality !== "ok") return { unclear: quality };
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

const count = (value) => value ?? 0;

/**
 * The entry after one more recording. read: readOutcome's, { unclear: "timed_out" } for a time that
 * ran out with nothing recorded, or { withoutMicrophone: true }.
 * - An unclear recording is not a reading: `reads` stays, and the item stays open. Six times out
 *   with nothing recorded close it as not heard (an older app sends them in a loop for "go on
 *   without the microphone").
 * - The AI service failing is never the child's fault and is not an unclear recording; its second
 *   failure on the item closes it as `uncertain`, as a failed check always counted.
 * - Going on without the microphone closes the item as not heard.
 * - A reading heard is counted. An ayah the checker was not sure of is read again, up to MAX_READS;
 *   a word that was not accepted is not read again: another word follows (nextItem).
 */
export function afterReading(entry, read) {
  const reads = count(entry.reads);
  if (read.withoutMicrophone) {
    return { ...entry, reads, decision: "unreadable", lastReason: "no_microphone", done: true };
  }
  if (read.unclear) {
    const timedOut = read.unclear === "timed_out";
    const timeouts = count(entry.timeouts) + (timedOut ? 1 : 0);
    const closed = timedOut && timeouts >= MAX_TIMEOUTS;
    return {
      ...entry,
      reads,
      unclear: count(entry.unclear) + 1,
      timeouts,
      lastReason: read.unclear,
      ...(closed ? { decision: "unreadable" } : {}),
      done: closed,
    };
  }
  if (read.aiFailed) {
    const aiFailures = count(entry.aiFailures) + 1;
    const closed = aiFailures >= MAX_AI_FAILURES;
    return {
      ...entry,
      reads,
      aiFailures,
      lastReason: "ai_unavailable",
      ...(closed ? { decision: "uncertain", wordErrors: 0, haraka: false, qalqala: false } : {}),
      done: closed,
    };
  }
  const counted = reads + 1;
  const again = read.decision === "uncertain" && entry.item.kind === "read_ayah";
  return {
    ...entry,
    ...read,
    reads: counted,
    lastReason: null,
    done: !again || counted >= MAX_READS,
  };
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
