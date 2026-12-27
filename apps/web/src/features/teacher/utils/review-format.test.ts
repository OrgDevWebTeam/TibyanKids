import { describe, expect, it } from "vitest";
import { offeredDecisions, surahName } from "./review-format";
import { type TeacherNote } from "@/features/teacher/api/teacher-api";

const ayat = [{ surah: 112, ayah: 3, surahNameAr: "الإخلاص", surahNameEn: "Al-Ikhlas" }];

describe("surahName", () => {
  it("names the surah in the page language, or gives its number", () => {
    expect(surahName("en", ayat, 112)).toBe("Al-Ikhlas");
    expect(surahName("ar", ayat, 112)).toBe("الإخلاص");
    expect(surahName("en", ayat, 113)).toBe("113");
  });
});

describe("offeredDecisions", () => {
  const note = { decisions: ["correct", "needs_practice", "poor_audio"] } as TeacherNote;

  it("offers the design's two answers when the API takes them", () => {
    expect(offeredDecisions(note)).toEqual(["correct", "needs_practice"]);
    expect(offeredDecisions({ ...note, decisions: ["noted"] })).toEqual([]);
  });
});
