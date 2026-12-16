import { type WordCheck } from "./arabic-api";

// Reading a word aloud on the Arabic planet (the words level). Each reading is checked by the AI word
// check, which says "accepted" or "not recognised", never "wrong" (ADR-0010); a recording it could
// not hear is "unclear". All three count as a try here, as on the Quran planet: after the third the
// child moves on to the next word, and nothing goes to the teacher (Arabic is self-practice).

/** Readings of a word before the child moves on (the API's TRIES). */
export const WORD_TRIES = 3;

/** A reading's outcome: checked, unclear, or not sent at all ("failed", not a try). */
export type Reading = WordCheck | { kind: "failed" };

/** After a reading: what the pet says, the tries so far, and whether the word is done. */
export function afterReading(
  triesBefore: number,
  reading: Reading,
): { lines: string[]; tries: number; done: boolean } {
  if (reading.kind === "failed") return { lines: ["send-failed"], tries: triesBefore, done: false };
  // The API counts the checked readings: on another device the child may have read it more.
  const tries =
    reading.kind === "checked" ? Math.max(triesBefore + 1, reading.tries) : triesBefore + 1;
  if (reading.kind === "checked" && reading.accepted) {
    return { lines: ["arabic-word-correct"], tries, done: true };
  }
  if (tries >= WORD_TRIES) return { lines: ["arabic-word-next"], tries, done: true };
  const line = reading.kind === "unclear" ? "arabic-word-unclear" : "arabic-word-try-again";
  return {
    lines: tries === WORD_TRIES - 1 ? [line, "one-more-try"] : [line],
    tries,
    done: false,
  };
}
