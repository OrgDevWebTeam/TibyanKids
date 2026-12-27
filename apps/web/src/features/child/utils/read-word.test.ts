import { describe, expect, test } from "vitest";
import { afterReading } from "./read-word";

const checked = (accepted: boolean, tries: number) =>
  ({ kind: "checked", accepted, tries, xp: 0 }) as const;

describe("afterReading", () => {
  test("a word read right is done, with Ismail's praise", () => {
    expect(afterReading(0, checked(true, 1))).toEqual({
      lines: ["arabic-word-correct"],
      tries: 1,
      done: true,
    });
  });

  test("a word not recognised is read again, and the pet says before the last try", () => {
    expect(afterReading(0, checked(false, 1))).toEqual({
      lines: ["arabic-word-try-again"],
      tries: 1,
      done: false,
    });
    expect(afterReading(1, checked(false, 2))).toEqual({
      lines: ["arabic-word-try-again", "one-more-try"],
      tries: 2,
      done: false,
    });
  });

  test("an unclear recording counts as a try too", () => {
    expect(afterReading(0, { kind: "unclear" })).toEqual({
      lines: ["arabic-word-unclear"],
      tries: 1,
      done: false,
    });
  });

  test("after the third try the child moves on, with no teacher", () => {
    expect(afterReading(2, { kind: "unclear" })).toEqual({
      lines: ["arabic-word-next"],
      tries: 3,
      done: true,
    });
    expect(afterReading(2, checked(false, 3)).done).toBe(true);
  });

  test("takes the API's count when it is higher", () => {
    expect(afterReading(0, checked(false, 3))).toMatchObject({ tries: 3, done: true });
    expect(afterReading(0, { kind: "unclear", tries: 3 })).toMatchObject({ tries: 3, done: true });
  });

  test("an item the API says is finished is not read again", () => {
    expect(afterReading(1, { kind: "finished" })).toEqual({
      lines: ["arabic-word-next"],
      tries: 3,
      done: true,
    });
  });

  test("a reading that could not be sent is not a try", () => {
    expect(afterReading(1, { kind: "failed" })).toEqual({
      lines: ["send-failed"],
      tries: 1,
      done: false,
    });
  });
});

describe("afterReading, for a sentence", () => {
  test("moves on with the sentence's own line after the third try", () => {
    expect(afterReading(2, checked(false, 3), "arabic-sentence-next")).toEqual({
      lines: ["arabic-sentence-next"],
      tries: 3,
      done: true,
    });
  });
});

describe("afterReading, with what was not heard as written", () => {
  const marked = (tries: number, marks: { words: number[]; letters: number[] }) =>
    ({ ...checked(false, tries), marks }) as const;

  test("asks the child to look at the coloured part, then says the item again", () => {
    expect(
      afterReading(0, marked(1, { words: [], letters: [1] }), "arabic-word-next", "word-W-BAYT"),
    ).toEqual({ lines: ["arabic-look-coloured", "word-W-BAYT"], tries: 1, done: false });
    expect(
      afterReading(
        1,
        marked(2, { words: [3], letters: [] }),
        "arabic-sentence-next",
        "sentence-S-BAYT",
      ).lines,
    ).toEqual(["arabic-look-coloured", "sentence-S-BAYT", "one-more-try"]);
  });

  test("with nothing marked, the pet only asks for another try", () => {
    expect(
      afterReading(0, marked(1, { words: [], letters: [] }), "arabic-word-next", "word-W-BAYT")
        .lines,
    ).toEqual(["arabic-word-try-again"]);
  });

  test("after the third try the child moves on, marked or not", () => {
    expect(
      afterReading(2, marked(3, { words: [0], letters: [] }), "arabic-sentence-next", "s").lines,
    ).toEqual(["arabic-sentence-next"]);
  });
});
