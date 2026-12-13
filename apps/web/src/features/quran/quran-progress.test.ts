import { describe, expect, it } from "vitest";
import { toQuranProgress } from "./quran-progress";

const KAWTHAR = { en: "Al-Kawthar", ar: "الكوثر" };
const IKHLAS = { en: "Al-Ikhlas", ar: "الإخلاص" };

describe("toQuranProgress", () => {
  it("keeps the current place, the waiting count and the memorized surahs in order", () => {
    expect(
      toQuranProgress({
        current: { surah: 112, name: IKHLAS, ayah: 3, percent: 50 },
        waitingForTeacher: 1,
        surahs: [
          { surah: 1, name: { en: "Al-Fatihah", ar: "الفاتحة" }, status: "in_progress" },
          { surah: 108, name: KAWTHAR, status: "memorized" },
          { surah: 112, name: IKHLAS, status: "memorized" },
          { surah: 113, name: { en: "Al-Falaq", ar: "الفلق" }, status: "not_started" },
        ],
      }),
    ).toEqual({
      current: { surah: 112, name: IKHLAS, ayah: 3, percent: 50 },
      waitingForTeacher: 1,
      memorized: [
        { surah: 108, name: KAWTHAR },
        { surah: 112, name: IKHLAS },
      ],
    });
  });

  it("has no current place for a child who has not started", () => {
    const progress = toQuranProgress({ current: null, waitingForTeacher: 0, surahs: [] });
    expect(progress).toEqual({ current: null, waitingForTeacher: 0, memorized: [] });
  });

  it("keeps the percentage and the count whole and in range", () => {
    const progress = toQuranProgress({
      current: { surah: 108, name: KAWTHAR, ayah: 2, percent: 140.6 },
      waitingForTeacher: -2,
      surahs: [],
    });
    expect(progress.current?.percent).toBe(100);
    expect(progress.waitingForTeacher).toBe(0);
  });

  it("leaves out a surah the API sends without a name", () => {
    const progress = toQuranProgress({
      current: { surah: 2, name: null, ayah: 1, percent: 0 },
      waitingForTeacher: 0,
      surahs: [{ surah: 2, name: null, status: "memorized" }],
    });
    expect(progress).toEqual({ current: null, waitingForTeacher: 0, memorized: [] });
  });
});
