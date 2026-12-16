import { describe, expect, test } from "vitest";
import { type ArabicLetter, type MeaningItem } from "./arabic-api";
import { buildLesson, shuffled } from "./arabic-lesson";
import { BRUSH, isTraced, leftAfter } from "./tracing";

const words = (text: string) => ({ ar: text, en: text });
const letter = (code: string, questions = 0): ArabicLetter => ({
  code,
  letter: code,
  name: words(code),
  questions: Array.from({ length: questions }, (_, index) => ({
    code: `${code}-${index}`,
    prompt: words("?"),
    choices: [],
  })),
});
const meaning = (code: string): MeaningItem => ({ code, word: code, choices: [] });
const done = (letters: number, meanings: number) => ({
  letters: { items: 2, done: letters, tries: 0 },
  meanings: { items: 2, done: meanings, tries: 0 },
});
const LETTERS = [letter("A", 2), letter("B")];
const MEANINGS = [meaning("M1"), meaning("M2")];
const kinds = (lesson: ReturnType<typeof buildLesson>) => lesson.steps.map((step) => step.kind);

describe("buildLesson", () => {
  test("is the letter's questions, its tracing and a word's meaning", () => {
    const lesson = buildLesson(LETTERS, MEANINGS, done(0, 0));
    expect(kinds(lesson)).toEqual(["question", "question", "trace", "meaning"]);
    expect(lesson).toMatchObject({ letter: { code: "A" }, step: 0, xp: 0 });
  });

  test("goes on to the next items, and round again after the last", () => {
    const lesson = buildLesson(LETTERS, MEANINGS, done(1, 2));
    expect(kinds(lesson)).toEqual(["trace", "meaning"]);
    expect(lesson.letter?.code).toBe("B");
    expect(lesson.steps[1]).toMatchObject({ item: { code: "M1" } });
  });

  test("resumes the kept lesson, even when its letter is already done", () => {
    const saved = { letter: "A", meaning: "M1", step: 3, xp: 15 };
    expect(buildLesson(LETTERS, MEANINGS, done(1, 0), saved)).toMatchObject({
      letter: { code: "A" },
      step: 3,
      xp: 15,
    });
  });

  test("starts again when the kept lesson's content is gone or shorter", () => {
    const gone = { letter: "Z", meaning: "M1", step: 1, xp: 5 };
    expect(buildLesson(LETTERS, MEANINGS, done(0, 0), gone)).toMatchObject({ step: 0, xp: 0 });
    const shorter = { letter: "B", meaning: "M1", step: 3, xp: 5 };
    expect(buildLesson(LETTERS, MEANINGS, done(0, 0), shorter)).toMatchObject({ step: 0, xp: 0 });
  });

  test("has no steps without content", () => {
    expect(buildLesson([], [], done(0, 0)).steps).toEqual([]);
  });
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
