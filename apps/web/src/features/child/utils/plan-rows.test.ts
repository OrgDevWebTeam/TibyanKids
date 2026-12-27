import { describe, expect, it } from "vitest";
import { planRows } from "./plan-rows";

const AYAT = [
  { surah: 1, ayah: 1, surahNameAr: "الفاتحة", surahNameEn: "Al-Fatiha", text: "x" },
  { surah: 112, ayah: 1, surahNameAr: "الإخلاص", surahNameEn: "Al-Ikhlas", text: "x" },
];

describe("planRows", () => {
  it("names the surah of an ayah mission and keeps the plan's order", () => {
    const rows = planRows(
      {
        date: "2026-12-03",
        timeZone: "Asia/Amman",
        items: [
          {
            kind: "content",
            reasonRule: "resume_lesson",
            contentId: "c1",
            title: "Letters",
            type: "lesson",
            domain: "arabic",
            estimatedMinutes: 10,
          },
          { kind: "ayah", reasonRule: "continue_quran", surah: 112, ayah: 2, text: "x" },
        ],
      },
      AYAT,
    );
    expect(rows.map((row) => row.kind)).toEqual(["content", "ayah"]);
    expect(rows[1]).toMatchObject({ surah: 112, ayah: 2, surahName: { en: "Al-Ikhlas" } });
    expect(rows[0]).toMatchObject({ title: "Letters", domain: "arabic", minutes: 10 });
  });

  it("leaves out content that was removed", () => {
    const rows = planRows(
      {
        date: "2026-12-03",
        timeZone: "Asia/Amman",
        items: [
          {
            kind: "content",
            reasonRule: "next_arabic",
            contentId: "c2",
            title: null,
            type: null,
            domain: null,
            estimatedMinutes: null,
          },
        ],
      },
      AYAT,
    );
    expect(rows).toEqual([]);
  });
});

describe("the Arabic planet's day", () => {
  it("is one mission with its level and count, done or not", () => {
    const rows = planRows(
      {
        date: "2026-12-16",
        timeZone: "Asia/Amman",
        items: [
          { kind: "arabic", reasonRule: "arabic_day", level: "words", count: 5, done: false },
        ],
      },
      AYAT,
    );
    expect(rows).toEqual([
      {
        kind: "arabic",
        key: "arabic_day:words",
        rule: "arabic_day",
        level: "words",
        count: 5,
        done: false,
      },
    ]);
  });
});
