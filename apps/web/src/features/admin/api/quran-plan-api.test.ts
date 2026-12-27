import { describe, expect, it } from "vitest";
import { moved, nextDay, repeatedDay, surahsOf } from "./quran-plan-api";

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

describe("a plan's days", () => {
  const surahs = [
    { surah: 1, ayat: 7 },
    { surah: 112, ayat: 4 },
  ];

  it("adds the next ayat of the last day's surah, then the next surah", () => {
    expect(nextDay([], surahs)).toEqual({ surah: 1, fromAyah: 1, toAyah: 3 });
    expect(nextDay([{ surah: 1, fromAyah: 1, toAyah: 5 }], surahs)).toEqual({
      surah: 1,
      fromAyah: 6,
      toAyah: 7,
    });
    expect(nextDay([{ surah: 1, fromAyah: 6, toAyah: 7 }], surahs)).toEqual({
      surah: 112,
      fromAyah: 1,
      toAyah: 3,
    });
    expect(nextDay([{ surah: 112, fromAyah: 1, toAyah: 4 }], surahs)).toEqual({
      surah: 1,
      fromAyah: 1,
      toAyah: 3,
    });
  });

  it("finds the first day with an ayah of an earlier day", () => {
    const day = (fromAyah: number, toAyah: number) => ({ surah: 1, fromAyah, toAyah });
    expect(repeatedDay([day(1, 3), day(4, 5)])).toBeNull();
    expect(repeatedDay([day(1, 3), day(4, 5), day(5, 6)])).toBe(3);
  });
});

describe("moved", () => {
  it("moves a day one place, and leaves the list as it is at either end", () => {
    expect(moved(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moved(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moved(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moved(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });
});
