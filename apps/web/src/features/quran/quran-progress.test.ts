import { describe, expect, it } from "vitest";
import { toQuranProgress } from "./quran-progress";

const EMPTY = { waiting: [], practice: [], review: null };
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
      ...EMPTY,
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
    expect(progress).toEqual({ ...EMPTY, current: null, waitingForTeacher: 0, memorized: [] });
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
    expect(progress).toEqual({ ...EMPTY, current: null, waitingForTeacher: 0, memorized: [] });
  });

  it("keeps the waiting recitations, what the AI was unsure about, and the latest review", () => {
    const progress = toQuranProgress({
      current: { surah: 112, name: IKHLAS, ayah: 3, percent: 50 },
      waitingForTeacher: 2,
      waiting: [
        {
          attemptId: "a1",
          ayah: 4,
          recordedAt: "2026-12-14T15:20:00.000Z",
          reason: "ai_unsure",
          about: { en: "the madd", ar: "المدّ" },
        },
        { attemptId: "a2", ayah: 3, recordedAt: "2026-12-14T15:00:00.000Z", reason: "not_checked" },
      ],
      surahs: [],
      reviews: [
        {
          ayah: 3,
          reviewedAt: "2026-12-14T16:00:00.000Z",
          comment: "  ",
          teacher: { id: "t1", name: "Maryam" },
        },
        { ayah: 2, reviewedAt: "2026-12-13T16:00:00.000Z", comment: "Older", teacher: null },
      ],
    });
    expect(progress.waiting).toEqual([
      {
        attemptId: "a1",
        ayah: 4,
        recordedAt: "2026-12-14T15:20:00.000Z",
        reason: "ai_unsure",
        about: { en: "the madd", ar: "المدّ" },
        hasRecording: false,
      },
      {
        attemptId: "a2",
        ayah: 3,
        recordedAt: "2026-12-14T15:00:00.000Z",
        reason: "not_checked",
        about: null,
        hasRecording: false,
      },
    ]);
    expect(progress.review).toEqual({
      ayah: 3,
      reviewedAt: "2026-12-14T16:00:00.000Z",
      comment: null,
      teacher: { id: "t1", name: "Maryam" },
      hasVoice: false,
    });
  });
});
