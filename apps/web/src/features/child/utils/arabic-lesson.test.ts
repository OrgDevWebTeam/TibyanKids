import { describe, expect, test } from "vitest";
import {
  type ArabicLetter,
  type ArabicSentence,
  type ArabicWord,
  type MeaningItem,
} from "@/features/child/api/arabic-api";
import {
  buildLesson,
  isLevelDone,
  lessonItems,
  serverLines,
  shuffled,
  stepLetter,
} from "./arabic-lesson";
import { BRUSH, isTraced, leftAfter } from "./tracing";

const words = (text: string) => ({ ar: text, en: text });
const letter = (code: string, questions = 1, finished = false): ArabicLetter => ({
  code,
  letter: code,
  name: words(code),
  finished,
  questions: Array.from({ length: questions }, (_, index) => ({
    code: `Q-${code}-${index}`,
    prompt: words("?"),
    choices: [],
  })),
});
const meaning = (code: string): MeaningItem => ({ code, word: code, choices: [] });
const done = (meanings: number) => ({ meanings: { items: 2, done: meanings, tries: 0 } });
const TODAY = [letter("A"), letter("B"), letter("C")];
const MEANINGS = [meaning("M1"), meaning("M2")];
const kinds = (lesson: ReturnType<typeof buildLesson>) => lesson.steps.map((step) => step.kind);

describe("buildLesson", () => {
  test("meets, asks and traces each of today's letters, then a word's meaning", () => {
    const lesson = buildLesson({ letters: TODAY, words: [] }, MEANINGS, done(0));
    expect(kinds(lesson)).toEqual([
      ...["meet", "question", "trace"],
      ...["meet", "question", "trace"],
      ...["meet", "question", "trace"],
      "meaning",
    ]);
    expect(lesson).toMatchObject({ step: 0, xp: 0 });
    expect(lesson.letters.map((item) => item.code)).toEqual(["A", "B", "C"]);
  });

  test("skips the letters traced earlier today, and goes round the meanings", () => {
    const lesson = buildLesson(
      { letters: [letter("A", 1, true), letter("B")], words: [] },
      MEANINGS,
      done(2),
    );
    expect(kinds(lesson)).toEqual(["meet", "question", "trace", "meaning"]);
    expect(lesson.letters.map((item) => item.code)).toEqual(["B"]);
    expect(lesson.steps[3]).toMatchObject({ item: { code: "M1" } });
  });

  test("is only the meaning once today's letters are all traced", () => {
    const traced = TODAY.map((item) => ({ ...item, finished: true }));
    expect(kinds(buildLesson({ letters: traced, words: [] }, MEANINGS, done(0)))).toEqual([
      "meaning",
    ]);
  });

  test("resumes the kept lesson while it is the same", () => {
    const saved = { items: "A,B,C", meaning: "M1", step: 4, xp: 15 };
    // A was traced on the way there: it stays behind the child, so the step is the very same one
    const letters = [letter("A", 1, true), letter("B"), letter("C")];
    const lesson = buildLesson({ letters, words: [] }, MEANINGS, done(1), saved);
    expect(lesson).toMatchObject({ step: 4, xp: 15 });
    expect(lesson.steps[4]).toMatchObject({ kind: "question", question: { code: "Q-B-0" } });
    // Kept again, it is still under all its letters
    expect(lessonItems(lesson)).toBe("A,B,C");
  });

  test("starts with what is left when it was finished further on another device", () => {
    const saved = { items: "A,B,C", meaning: "M1", step: 1, xp: 0 };
    const letters = [letter("A", 1, true), letter("B", 1, true), letter("C")];
    const lesson = buildLesson({ letters, words: [] }, MEANINGS, done(1), saved);
    expect(lesson.step).toBe(0);
    expect(lessonItems(lesson)).toBe("C");
  });

  test("starts again when the day's letters or the word changed, or it is shorter", () => {
    const start = { step: 0, xp: 0 };
    const other = { items: "A,B", meaning: "M1", step: 1, xp: 5 };
    expect(buildLesson({ letters: TODAY, words: [] }, MEANINGS, done(0), other)).toMatchObject(
      start,
    );
    const gone = { items: "A,B,C", meaning: "M9", step: 1, xp: 5 };
    expect(buildLesson({ letters: TODAY, words: [] }, MEANINGS, done(0), gone)).toMatchObject(
      start,
    );
    const longer = { items: "A,B,C", meaning: "M1", step: 10, xp: 5 };
    expect(buildLesson({ letters: TODAY, words: [] }, MEANINGS, done(0), longer)).toMatchObject(
      start,
    );
  });

  test("has no steps without content", () => {
    expect(buildLesson({ letters: [], words: [] }, [], done(0)).steps).toEqual([]);
  });
});

describe("buildLesson at the words level", () => {
  const word = (code: string, finished = false): ArabicWord => ({
    code,
    word: code,
    meaning: words(code),
    letters: [],
    meaningQuestion: meaning(`M-${code}`),
    tries: 0,
    finished,
  });

  test("reads each of today's words, then answers its meaning", () => {
    const lesson = buildLesson({ letters: [], words: [word("W1"), word("W2")] }, MEANINGS, done(0));
    expect(kinds(lesson)).toEqual(["word", "meaning", "word", "meaning"]);
    expect(lesson.steps[1]).toMatchObject({ item: { code: "M-W1" } });
    expect(lessonItems(lesson)).toBe("W1,W2");
  });

  test("skips the words finished earlier today, and resumes under the words' codes", () => {
    const today = { letters: [], words: [word("W1", true), word("W2"), word("W3")] };
    expect(lessonItems(buildLesson(today, MEANINGS, done(0)))).toBe("W2,W3");
    const saved = { items: "W2,W3", step: 2, xp: 5 };
    expect(buildLesson(today, MEANINGS, done(0), saved)).toMatchObject({ step: 2, xp: 5 });
  });

  test("goes on with the meaning of a word already read", () => {
    const today = { letters: [], words: [word("W1", true), word("W2")] };
    const lesson = buildLesson(today, MEANINGS, done(0), { items: "W1,W2", step: 1, xp: 5 });
    expect(lesson.steps[lesson.step]).toMatchObject({ kind: "meaning", item: { code: "M-W1" } });
  });
});

describe("buildLesson at the sentences level", () => {
  const sentence = (code: string, finished = false): ArabicSentence => ({
    code,
    words: ["a", null, "c"],
    gap: 1,
    question: { code: `Q-GAP-${code}`, prompt: words("?"), choices: [] },
    tries: 0,
    finished,
  });

  test("fills and reads each of today's sentences not finished, with no meaning at the end", () => {
    const today = { letters: [], words: [], sentences: [sentence("S1", true), sentence("S2")] };
    const lesson = buildLesson(today, MEANINGS, done(0));
    expect(kinds(lesson)).toEqual(["sentence"]);
    expect(lessonItems(lesson)).toBe("S2");
    const resumed = { letters: [], words: [], sentences: [sentence("S2"), sentence("S3")] };
    const kept = { items: "S2,S3", step: 1, xp: 5 };
    expect(buildLesson(resumed, MEANINGS, done(0), kept)).toMatchObject({ step: 1, xp: 5 });
  });
});

describe("isLevelDone", () => {
  const count = (items: number) => ({ items, done: items, tries: items });
  const progress = {
    letters: count(28),
    words: count(0),
    meanings: count(2),
    sentences: count(5),
  };
  const none = { letters: [], words: [], sentences: [] };

  test("is when the level has items and the API has no next ones", () => {
    expect(isLevelDone({ level: "letters", ...none }, progress)).toBe(true);
    expect(isLevelDone({ level: "letters", ...none, letters: TODAY }, progress)).toBe(false);
    expect(isLevelDone({ level: "words", ...none }, progress)).toBe(false);
    expect(isLevelDone({ level: null, ...none }, progress)).toBe(false);
  });
});

test("stepLetter names the letter of a step, the question's too", () => {
  const lesson = buildLesson({ letters: TODAY, words: [] }, MEANINGS, done(0));
  expect(lesson.steps.map((step) => stepLetter(step, lesson.letters)?.code)).toEqual([
    ...["A", "A", "A", "B", "B", "B", "C", "C", "C"],
    undefined,
  ]);
});

test("shuffled keeps every item and leaves the list alone", () => {
  const items = [1, 2, 3, 4];
  expect(shuffled(items, () => 0)).toEqual([2, 3, 4, 1]);
  expect(shuffled(items).sort()).toEqual(items);
  expect(items).toEqual([1, 2, 3, 4]);
});

describe("tracing", () => {
  test("takes off the points the finger passed over, between the two places too", () => {
    const points = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: BRUSH + 1 },
    ];
    expect(leftAfter(points, { x: 0, y: 0 }, { x: 200, y: 0 })).toEqual([{ x: 100, y: BRUSH + 1 }]);
  });

  test("is traced once nearly all of the letter is covered", () => {
    expect(isTraced(100, 8)).toBe(true);
    expect(isTraced(100, 9)).toBe(false);
    expect(isTraced(0, 0)).toBe(false);
  });
});

describe("serverLines", () => {
  test("gives the API's clips of the admin's words and sentences, by line key", () => {
    const word = { code: "W-X1", voiceUrl: "/api/v1/arabic/voice/W-X1" } as ArabicWord;
    const own = { code: "W-BAYT" } as ArabicWord;
    const sentence = { code: "S-X2", voiceUrl: "/api/v1/arabic/voice/S-X2" } as ArabicSentence;
    expect(
      serverLines([
        { kind: "word", word },
        { kind: "word", word: own },
        { kind: "sentence", sentence },
      ]),
    ).toEqual({
      "word-W-X1": "/api/v1/arabic/voice/W-X1",
      "sentence-S-X2": "/api/v1/arabic/voice/S-X2",
    });
  });
});
