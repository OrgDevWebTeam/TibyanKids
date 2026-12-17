import { describe, expect, it } from "vitest";
import { levelOf, subjectOf } from "./student-format";
import { toStudent } from "./teacher-api";

// My students' helpers (Figma "Teacher dashboard", 12 · My students).

const place = { surah: 112, name: { en: "Al-Ikhlas", ar: "الإخلاص" }, ayah: 3 };

describe("subjectOf", () => {
  it("is Arabic only for a child with an Arabic level and no Quran level", () => {
    expect(subjectOf({ quranLevel: null, arabicLevel: 3 })).toBe("arabic");
    expect(subjectOf({ quranLevel: 2, arabicLevel: 3 })).toBe("quran");
    expect(subjectOf({ quranLevel: null, arabicLevel: null })).toBe("quran");
  });
});

describe("levelOf", () => {
  it("names the level as the design writes it", () => {
    expect(levelOf({ quranLevel: 2, arabicLevel: null, current: place })).toEqual({
      kind: "juzAmma",
      level: 2,
    });
    expect(levelOf({ quranLevel: 2, arabicLevel: null, current: { ...place, surah: 18 } })).toEqual(
      { kind: "quran", level: 2 },
    );
    expect(levelOf({ quranLevel: 1, arabicLevel: null, current: null })).toEqual({
      kind: "quran",
      level: 1,
    });
    expect(levelOf({ quranLevel: null, arabicLevel: 3, current: null })).toEqual({
      kind: "letters",
      level: 3,
    });
    expect(levelOf({ quranLevel: null, arabicLevel: null, current: null })).toBeUndefined();
  });
});

describe("toStudent", () => {
  it("keeps what the cards need and fills in what is missing", () => {
    expect(
      toStudent({
        id: "c1",
        name: "Layla",
        nickname: null,
        quranLevel: 2,
        current: place,
        lastReview: { decision: "correct", reviewedAt: "2026-12-02T09:00:00.000Z" },
        messagesSent: 1,
      } as Parameters<typeof toStudent>[0]),
    ).toEqual({
      id: "c1",
      name: "Layla",
      quranLevel: 2,
      arabicLevel: null,
      current: place,
      lastReview: { decision: "correct", reviewedAt: "2026-12-02T09:00:00.000Z" },
      messagesSent: 1,
    });
    expect(toStudent({ id: "c2", name: "Sara" } as Parameters<typeof toStudent>[0])).toMatchObject({
      current: null,
      lastReview: null,
      messagesSent: 0,
    });
  });
});
