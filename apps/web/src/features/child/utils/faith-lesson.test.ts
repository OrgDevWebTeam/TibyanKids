import { beforeEach, describe, expect, test, vi } from "vitest";
import { type FaithLesson } from "@/features/child/api/faith-api";
import {
  FAITH_STORAGE_NAME,
  askedInOrder,
  faithPlace,
  hasSomething,
  keepFaithPlace,
} from "./faith-lesson";

// Tests run in Node, which has no localStorage: an in-memory stand-in with the same methods.
function memoryStorage(): Pick<Storage, "getItem" | "setItem"> {
  const values = new Map<string, string>();
  return {
    getItem: (name) => values.get(name) ?? null,
    setItem: (name, value) => void values.set(name, value),
  };
}

const question = (code: string) => ({ code, prompt: { ar: code, en: code }, choices: [] });
const WUDU: FaithLesson = {
  id: "wudu",
  title: { ar: "الوضوء", en: "Wudu’" },
  questions: [question("Q1"), question("Q2")],
};

describe("a lesson with a video", () => {
  const video = { durationSeconds: 60 };
  const questions = [question("LAST"), { ...question("B"), at: 40 }, { ...question("A"), at: 5 }];

  test("asks the video's questions by their second, then the rest", () => {
    const codes = askedInOrder({ ...WUDU, video, questions }).map(({ code }) => code);
    expect(codes).toEqual(["A", "B", "LAST"]);
    // Without its video, the author's order stays
    expect(askedInOrder({ ...WUDU, questions })).toEqual(questions);
  });

  test("opens with only a video, but not empty", () => {
    expect(hasSomething({ ...WUDU, questions: [], video })).toBe(true);
    expect(hasSomething({ ...WUDU, questions: [] })).toBe(false);
    expect(hasSomething(null)).toBe(false);
  });
});

describe("the Faith lesson kept on this device", () => {
  beforeEach(() => vi.stubGlobal("localStorage", memoryStorage()));

  test("opens where the child stopped, and from the start once it is finished", () => {
    expect(faithPlace("layla", WUDU)).toEqual({ step: 0, xp: 0 });
    keepFaithPlace("layla", WUDU, { step: 1, xp: 5 });
    expect(faithPlace("layla", WUDU)).toEqual({ step: 1, xp: 5 });
    expect(faithPlace("adam", WUDU)).toEqual({ step: 0, xp: 0 });
    keepFaithPlace("layla", WUDU, undefined);
    expect(faithPlace("layla", WUDU)).toEqual({ step: 0, xp: 0 });
  });

  test("goes on at the first question not answered, when another device went further", () => {
    const [first, ...rest] = WUDU.questions;
    const further = { ...WUDU, questions: [{ ...first!, answered: true }, ...rest] };
    expect(faithPlace("layla", further)).toEqual({ step: 1, xp: 0 });
    keepFaithPlace("layla", WUDU, { step: 1, xp: 5 });
    expect(faithPlace("layla", further)).toEqual({ step: 1, xp: 5 });
  });

  test("starts again on another lesson, a step that is gone or a broken value", () => {
    keepFaithPlace("layla", WUDU, { step: 1, xp: 5 });
    expect(faithPlace("layla", { ...WUDU, id: "salah" })).toEqual({ step: 0, xp: 0 });
    expect(faithPlace("layla", { ...WUDU, questions: [question("Q1")] }).step).toBe(0);
    localStorage.setItem(FAITH_STORAGE_NAME, "not json");
    expect(faithPlace("layla", WUDU)).toEqual({ step: 0, xp: 0 });
  });
});
