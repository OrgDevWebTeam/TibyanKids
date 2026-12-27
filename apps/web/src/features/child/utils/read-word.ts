import { type WordCheck } from "@/features/child/api/arabic-api";

// Reading a word or sentence aloud. Accepted, not recognised or unclear: each is a try, and the third moves on.

/** Readings of a word or a sentence before the child moves on (the API's TRIES). */
export const WORD_TRIES = 3;

/** A reading's outcome: checked, unclear, or not sent at all ("failed", not a try). */
export type Reading = WordCheck | { kind: "failed" };

/** What the pet says after a reading, and whether the word is done. */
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
