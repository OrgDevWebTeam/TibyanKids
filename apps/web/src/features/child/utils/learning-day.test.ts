import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COUNT_STEPS_MS,
  LEARNING_DAY_STORAGE_NAME,
  countAt,
  isLearningDone,
  keepLearningShown,
  shouldShowLearningDone,
} from "./learning-day";

const DONE = [{ done: true }, { done: true }];
const DAY = "2026-12-18";

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
  });
});

afterEach(() => vi.unstubAllGlobals());

describe("isLearningDone", () => {
  it("needs every item of the plan finished", () => {
    expect(isLearningDone(DONE)).toBe(true);
    expect(isLearningDone([{ done: true }, { done: false }])).toBe(false);
  });

  it("is not done when the plan is empty or the API does not say", () => {
    expect(isLearningDone([])).toBe(false);
    expect(isLearningDone([{ done: true }, {}])).toBe(false);
  });
});

describe("shouldShowLearningDone", () => {
  it("shows once a day for each child", () => {
    expect(shouldShowLearningDone("a", DAY, DONE)).toBe(true);
    keepLearningShown("a", DAY);
    expect(shouldShowLearningDone("a", DAY, DONE)).toBe(false);
    expect(shouldShowLearningDone("b", DAY, DONE)).toBe(true);
    expect(shouldShowLearningDone("a", "2026-12-19", DONE)).toBe(true);
  });

  it("never shows before the plan is finished, or without storage", () => {
    expect(shouldShowLearningDone("a", DAY, [{ done: false }])).toBe(false);
    store.set(LEARNING_DAY_STORAGE_NAME, "{not json");
    expect(shouldShowLearningDone("a", DAY, DONE)).toBe(false);
    vi.stubGlobal("localStorage", undefined);
    expect(shouldShowLearningDone("a", DAY, DONE)).toBe(false);
  });
});

describe("countAt", () => {
  it("counts from the total before today to the total now, as in the design", () => {
    const shown = [0, ...COUNT_STEPS_MS.keys()].map((_, step) => countAt(1290, 50, step));
    expect(shown[0]).toBe(1240);
    expect(shown[1]).toBe(1245);
    expect(shown.at(-1)).toBe(1290);
  });
});
