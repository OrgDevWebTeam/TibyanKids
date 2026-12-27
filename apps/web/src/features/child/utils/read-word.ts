import { type WordCheck } from "@/features/child/api/arabic-api";

// Reading a word or a sentence aloud on the Arabic planet (the words and sentences levels). Each
// reading is checked by the AI, which says "accepted" or "not recognised", never "wrong" (ADR-0010);
// a recording it could not hear is "unclear". All three count as a try, here and in the API, as on
// the Quran planet: after the third the child moves on. An item the API says is already finished
// is not read again.

/** Readings of a word or a sentence before the child moves on (the API's TRIES). */
export const WORD_TRIES = 3;

/** A reading's outcome: checked, unclear, or not sent at all ("failed", not a try). */
export type Reading = WordCheck | { kind: "failed" };

/**
 * After a reading: what the pet says, the tries so far, and whether the word (or sentence) is done.
 * `nextLine` is what the pet says when the child moves on after the last try. When the check marked
 * what was not heard as written, the pet asks the child to look at it and says the item again
 * (`itemLine`, its own clip).
 */
export function afterReading(
  triesBefore: number,
  reading: Reading,
  nextLine = "arabic-word-next",
  itemLine?: string,
): { lines: string[]; tries: number; done: boolean } {
  if (reading.kind === "failed") return { lines: ["send-failed"], tries: triesBefore, done: false };
  if (reading.kind === "finished") return { lines: [nextLine], tries: WORD_TRIES, done: true };
  // The API counts the readings: on another device the child may have read it more.
  const tries = Math.max(triesBefore + 1, reading.tries ?? 0);
  if (reading.kind === "checked" && reading.accepted) {
    return { lines: ["arabic-word-correct"], tries, done: true };
  }
  if (tries >= WORD_TRIES) return { lines: [nextLine], tries, done: true };
  const marked =
    reading.kind === "checked" &&
    itemLine !== undefined &&
    (reading.marks?.words.length ?? 0) + (reading.marks?.letters.length ?? 0) > 0;
  let lines = [reading.kind === "unclear" ? "arabic-word-unclear" : "arabic-word-try-again"];
  if (marked && itemLine) lines = ["arabic-look-coloured", itemLine];
  return {
    lines: tries === WORD_TRIES - 1 ? [...lines, "one-more-try"] : lines,
    tries,
    done: false,
  };
}
