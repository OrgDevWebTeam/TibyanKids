import { describe, expect, it } from "vitest";
import { toQuranProgress } from "./quran-progress";

const EMPTY = { waiting: [], practice: [], reviews: [], reviewer: null };
const overall = (ayat = 0, ayatMemorized = 0) => ({
  ayat,
  ayatMemorized,
  percent: ayat ? Math.floor((ayatMemorized / ayat) * 100) : 0,
});
const KAWTHAR = { en: "Al-Kawthar", ar: "الكوثر" };
const IKHLAS = { en: "Al-Ikhlas", ar: "الإخلاص" };

describe("toQuranProgress", () => {
  it("keeps the current place, the waiting count and the memorized surahs in order", () => {
    expect(
      toQuranProgress({
        current: { surah: 112, name: IKHLAS, ayah: 3, percent: 50 },
        waitingForTeacher: 1,
        surahs: [
          {
            surah: 1,
            name: { en: "Al-Fatihah", ar: "الفاتحة" },
            status: "in_progress",
            ayat: 7,
            ayatMemorized: 2,
          },
          { surah: 108, name: KAWTHAR, status: "memorized", ayat: 3, ayatMemorized: 3 },
          { surah: 112, name: IKHLAS, status: "memorized", ayat: 4, ayatMemorized: 4 },
          { surah: 113, name: { en: "Al-Falaq", ar: "الفلق" }, status: "not_started", ayat: 5 },
        ],
      }),
    ).toEqual({
      ...EMPTY,
      overall: overall(19, 9),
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
    expect(progress).toEqual({
      ...EMPTY,
      overall: overall(),
      current: null,
      waitingForTeacher: 0,
      memorized: [],
    });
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
    expect(progress).toEqual({
      ...EMPTY,
      overall: overall(),
      current: null,
      waitingForTeacher: 0,
      memorized: [],
    });
  });

  it("keeps the waiting recitations, what the AI was unsure about, and every review with only what was sent", () => {
    const progress = toQuranProgress({
      current: { surah: 112, name: IKHLAS, ayah: 3, percent: 50 },
      waitingForTeacher: 2,
      waiting: [
        {
          attemptId: "a1",
          name: IKHLAS,
          ayah: 4,
          recordedAt: "2026-12-14T15:20:00.000Z",
          reason: "ai_unsure",
          about: { en: "the madd", ar: "المدّ" },
          hasRecording: true,
        },
        { attemptId: "a2", ayah: 3, recordedAt: "2026-12-14T15:00:00.000Z", reason: "not_checked" },
      ],
      surahs: [],
      reviews: [
        {
          attemptId: "a3",
          name: IKHLAS,
          ayah: 3,
          decision: "correct",
          voice: { available: true },
          hasRecording: true,
          reviewedAt: "2026-12-14T16:00:00.000Z",
          comment: "  ",
          teacher: { id: "t1", name: "Maryam" },
        },
        {
          attemptId: "a4",
          decision: "needs_practice",
          ayah: 2,
          reviewedAt: "2026-12-13T16:00:00.000Z",
          comment: "Older",
          teacher: null,
        },
      ],
    });
    expect(progress.waiting).toEqual([
      {
        attemptId: "a1",
        name: IKHLAS,
        ayah: 4,
        recordedAt: "2026-12-14T15:20:00.000Z",
        reason: "ai_unsure",
        about: { en: "the madd", ar: "المدّ" },
        hasRecording: true,
      },
      {
        attemptId: "a2",
        name: null,
        ayah: 3,
        recordedAt: "2026-12-14T15:00:00.000Z",
        reason: "not_checked",
        about: null,
        hasRecording: false,
      },
    ]);
    expect(progress.reviews).toHaveLength(2);
    expect(progress.reviews[1]).toMatchObject({
      attemptId: "a4",
      comment: "Older",
      voice: null,
      hasRecording: false,
    });
    expect(progress.reviews[0]).toEqual({
      attemptId: "a3",
      name: IKHLAS,
      decision: "correct",
      ayah: 3,
      reviewedAt: "2026-12-14T16:00:00.000Z",
      comment: null,
      teacher: { id: "t1", name: "Maryam" },
      voice: { available: true },
      hasRecording: true,
    });
  });
});
