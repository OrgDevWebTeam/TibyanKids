import { beforeEach, describe, expect, test, vi } from "vitest";
import { type FaithLesson } from "./faith-api";
import { FAITH_STORAGE_NAME, faithPlace, keepFaithPlace } from "./faith-lesson";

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

  test("starts again on another lesson, a step that is gone or a broken value", () => {
    keepFaithPlace("layla", WUDU, { step: 1, xp: 5 });
    expect(faithPlace("layla", { ...WUDU, id: "salah" })).toEqual({ step: 0, xp: 0 });
    expect(faithPlace("layla", { ...WUDU, questions: [question("Q1")] }).step).toBe(0);
    localStorage.setItem(FAITH_STORAGE_NAME, "not json");
    expect(faithPlace("layla", WUDU)).toEqual({ step: 0, xp: 0 });
  });
});
