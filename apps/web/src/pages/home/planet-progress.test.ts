import { afterEach, describe, expect, it, vi } from "vitest";
import { getArabicProgress } from "@/features/arabic/arabic-api";
import { getQuranAyat } from "@/features/quran/quran-progress";
import { apiRequest } from "@/lib/api/client";
import {
  currentLesson,
  loadPlanetProgress,
  loadPlanetSteps,
  percentDone,
  stepsPercent,
} from "./planet-progress";

vi.mock("@/features/arabic/arabic-api", () => ({ getArabicProgress: vi.fn() }));
vi.mock("@/features/quran/quran-progress", () => ({ getQuranAyat: vi.fn() }));

vi.mock("@/lib/api/client", () => ({ apiRequest: vi.fn() }));

const stage = (done: number, items: number) => ({ done, items, tries: done });

afterEach(() => vi.resetAllMocks());

describe("percentDone", () => {
  it("counts everything together and rounds down, so 100 is all of it", () => {
    expect(percentDone([stage(3, 5)])).toBe(60);
    expect(percentDone([stage(1, 1), stage(198, 199)])).toBe(99);
    expect(percentDone([stage(5, 5), stage(2, 2)])).toBe(100);
  });

  it("has no ring before the first step, or with nothing to learn", () => {
    expect(percentDone([stage(0, 5)])).toBeUndefined();
    expect(percentDone([stage(0, 0)])).toBeUndefined();
    expect(percentDone([])).toBeUndefined();
  });
});

const refused = { ok: false, error: { kind: "forbidden" } } as const;

describe("loadPlanetProgress", () => {
  it("reads the Arabic stages, the Quran's ayat and the other planets' lessons", async () => {
    vi.mocked(getArabicProgress).mockResolvedValue({
      ok: true,
      data: {
        letters: stage(4, 4),
        words: stage(2, 2),
        meanings: stage(2, 2),
        sentences: stage(2, 2),
      },
    });
    vi.mocked(getQuranAyat).mockResolvedValue({ ok: true, data: { done: 12, items: 20 } });
    vi.mocked(apiRequest).mockResolvedValue({
      ok: true,
      data: {
        progress: {
          character: { completed: 2, total: 5 },
          faith: { completed: 0, total: 3 },
          story: { completed: 0, total: 0 },
        },
      },
    });
    const { progress, lessons } = await loadPlanetProgress("t", "c1");
    expect(progress).toEqual({ arabic: 100, quran: 60, manners: 40 });
    expect(currentLesson(lessons.manners)).toEqual({ number: 3, total: 5 });
    expect(currentLesson(lessons.faith)).toEqual({ number: 1, total: 3 });
    expect(currentLesson(lessons.story)).toBeUndefined();
    expect(currentLesson(lessons.arabic)).toBeUndefined();
    expect(currentLesson(lessons.quran)).toBeUndefined();
  });

  it("leaves out a planet whose progress the API refuses", async () => {
    vi.mocked(getArabicProgress).mockResolvedValue({
      ok: true,
      data: {
        letters: stage(1, 4),
        words: stage(0, 2),
        meanings: stage(0, 2),
        sentences: stage(0, 2),
      },
    });
    vi.mocked(getQuranAyat).mockResolvedValue(refused);
    vi.mocked(apiRequest).mockResolvedValue(refused);
    const { progress, lessons } = await loadPlanetProgress("t", "c1");
    expect(progress).toEqual({ arabic: 10 });
    expect(Object.keys(lessons)).toEqual(["arabic"]);
  });
});

describe("loadPlanetSteps", () => {
  it("adds up each planet's steps, and leaves out a planet the API refuses", async () => {
    vi.mocked(getArabicProgress).mockResolvedValue({
      ok: true,
      data: {
        letters: stage(1, 4),
        words: stage(1, 2),
        meanings: stage(0, 2),
        sentences: stage(0, 2),
      },
    });
    vi.mocked(getQuranAyat).mockResolvedValue({ ok: true, data: { done: 0, items: 20 } });
    vi.mocked(apiRequest).mockResolvedValue(refused);
    expect(await loadPlanetSteps("t", "c1")).toEqual({
      arabic: { done: 2, items: 10 },
      quran: { done: 0, items: 20 },
    });
  });

  it("a planet that was started is never 0%", () => {
    expect(stepsPercent({ done: 0, items: 300 })).toBe(0);
    expect(stepsPercent({ done: 1, items: 300 })).toBe(1);
    expect(stepsPercent({ done: 150, items: 300 })).toBe(50);
    expect(stepsPercent({ done: 0, items: 0 })).toBe(0);
  });
});
