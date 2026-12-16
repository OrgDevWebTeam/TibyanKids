import { describe, expect, test } from "vitest";
import { type ArabicLetter, type MeaningItem } from "./arabic-api";
import { buildLesson, shuffled, stepLetter } from "./arabic-lesson";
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
    const lesson = buildLesson(TODAY, MEANINGS, done(0));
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
    const lesson = buildLesson([letter("A", 1, true), letter("B")], MEANINGS, done(2));
    expect(kinds(lesson)).toEqual(["meet", "question", "trace", "meaning"]);
    expect(lesson.letters.map((item) => item.code)).toEqual(["B"]);
    expect(lesson.steps[3]).toMatchObject({ item: { code: "M1" } });
  });

  test("is only the meaning once today's letters are all traced", () => {
    const traced = TODAY.map((item) => ({ ...item, finished: true }));
    expect(kinds(buildLesson(traced, MEANINGS, done(0)))).toEqual(["meaning"]);
  });

  test("resumes the kept lesson while it is the same", () => {
    const saved = { letters: "A,B,C", meaning: "M1", step: 4, xp: 15 };
    expect(buildLesson(TODAY, MEANINGS, done(1), saved)).toMatchObject({ step: 4, xp: 15 });
  });

  test("starts again when the day's letters or the word changed, or it is shorter", () => {
    const start = { step: 0, xp: 0 };
    const other = { letters: "A,B", meaning: "M1", step: 1, xp: 5 };
    expect(buildLesson(TODAY, MEANINGS, done(0), other)).toMatchObject(start);
    const gone = { letters: "A,B,C", meaning: "M9", step: 1, xp: 5 };
    expect(buildLesson(TODAY, MEANINGS, done(0), gone)).toMatchObject(start);
    const longer = { letters: "A,B,C", meaning: "M1", step: 10, xp: 5 };
    expect(buildLesson(TODAY, MEANINGS, done(0), longer)).toMatchObject(start);
  });

  test("has no steps without content", () => {
    expect(buildLesson([], [], done(0)).steps).toEqual([]);
  });
});

test("stepLetter names the letter of a step, the question's too", () => {
  const lesson = buildLesson(TODAY, MEANINGS, done(0));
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
