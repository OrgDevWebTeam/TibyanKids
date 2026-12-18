import { describe, expect, it } from "vitest";
import { surahsOf } from "./quran-plan-api";

describe("surahsOf", () => {
  it("lists each surah once, in order, with its number of ayat", () => {
    const ayah = (surah: number, number: number) => ({
      surah,
      ayah: number,
      surahNameAr: `س${surah}`,
      surahNameEn: `S${surah}`,
    });
    expect(surahsOf([ayah(112, 1), ayah(1, 1), ayah(112, 4), ayah(112, 2), ayah(1, 2)])).toEqual([
      { surah: 1, nameAr: "س1", nameEn: "S1", ayat: 2 },
      { surah: 112, nameAr: "س112", nameEn: "S112", ayat: 4 },
    ]);
  });
});
