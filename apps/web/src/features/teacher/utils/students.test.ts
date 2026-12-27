import { describe, expect, it } from "vitest";
import { subjectOf } from "./student-format";
import { toStudent } from "@/features/teacher/api/students-api";

// My students' helpers (Figma "Teacher dashboard", 12 · My students).

const place = { surah: 112, name: { en: "Al-Ikhlas", ar: "الإخلاص" }, ayah: 3 };

describe("subjectOf", () => {
  it("is Arabic only for a child with an Arabic level and no Quran level", () => {
    expect(subjectOf({ quranLevel: null, arabicLevel: 3 })).toBe("arabic");
    expect(subjectOf({ quranLevel: 2, arabicLevel: 3 })).toBe("quran");
    expect(subjectOf({ quranLevel: null, arabicLevel: null })).toBe("quran");
  });
});

describe("toStudent", () => {
  it("keeps what the cards need and fills in what is missing", () => {
    expect(
      toStudent({
        id: "c1",
        name: "Layla",
        nickname: null,
        level: "advanced",
        quranLevel: 2,
        current: place,
        lastReview: { decision: "correct", reviewedAt: "2026-12-02T09:00:00.000Z" },
        messagesSent: 1,
      } as Parameters<typeof toStudent>[0]),
    ).toEqual({
      id: "c1",
      name: "Layla",
      level: "advanced",
      quranLevel: 2,
      arabicLevel: null,
      current: place,
      lastReview: { decision: "correct", reviewedAt: "2026-12-02T09:00:00.000Z" },
      messagesSent: 1,
    });
    expect(toStudent({ id: "c2", name: "Sara" } as Parameters<typeof toStudent>[0])).toMatchObject({
      level: null,
      current: null,
      lastReview: null,
      messagesSent: 0,
    });
  });
});
