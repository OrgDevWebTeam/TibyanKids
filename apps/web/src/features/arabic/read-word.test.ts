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
