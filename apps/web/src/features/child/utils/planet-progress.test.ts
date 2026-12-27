import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "@/shared/api/client";
import { currentLesson, loadPlanetProgress, percentDone } from "./planet-progress";

vi.mock("@/shared/api/client", () => ({ apiRequest: vi.fn() }));

afterEach(() => vi.resetAllMocks());

describe("percentDone", () => {
  it("rounds down, so 100 is all of it", () => {
    expect(percentDone({ done: 3, items: 5 })).toBe(60);
    expect(percentDone({ done: 199, items: 200 })).toBe(99);
    expect(percentDone({ done: 7, items: 7 })).toBe(100);
  });

  it("has no ring before the first step, or with nothing to learn", () => {
    expect(percentDone({ done: 0, items: 5 })).toBeUndefined();
    expect(percentDone({ done: 0, items: 0 })).toBeUndefined();
  });
});

describe("loadPlanetProgress", () => {
  it("reads what the child finished of their level on every planet", async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      ok: true,
      data: {
        progress: {
          quran: { completed: 12, total: 20 },
          arabic: { completed: 28, total: 28 },
          character: { completed: 2, total: 5 },
          faith: { completed: 0, total: 3 },
          story: { completed: 0, total: 0 },
        },
      },
    });
    const { progress, lessons } = await loadPlanetProgress("t", "c1");
    expect(progress).toEqual({ quran: 60, arabic: 100, manners: 40 });
    expect(currentLesson(lessons.manners)).toEqual({ number: 3, total: 5 });
    expect(currentLesson(lessons.faith)).toEqual({ number: 1, total: 3 });
    expect(currentLesson(lessons.story)).toBeUndefined();
    expect(currentLesson(lessons.arabic)).toBeUndefined();
    // An ayah is not a lesson
    expect(currentLesson(lessons.quran)).toBeUndefined();
  });

  it("has none when the API refuses", async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      ok: false,
      error: { kind: "forbidden" },
    } as never);
    expect(await loadPlanetProgress("t", "c1")).toEqual({ progress: {}, lessons: {} });
  });
});
