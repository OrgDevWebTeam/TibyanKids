// The lesson of the day's ayat (src/features/quran/services/quranLessons.js)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  daysOf,
  nextLesson,
  nextPlanDay,
} from "../../../src/features/quran/services/quranLessons.js";
import { AYAT } from "../../../src/features/quran/services/referenceAyat.js";

const ayat = AYAT.map(({ surah, ayah }) => ({ surah, ayah }));

describe("Quran lessons", () => {
  it("starts at the first ayah, and goes on after the last lesson", () => {
    assert.deepEqual(nextLesson(ayat, null, 5), { surah: 1, fromAyah: 1, toAyah: 5 });
    assert.deepEqual(nextLesson(ayat, { surah: 1, ayah: 5 }, 5), {
      surah: 1,
      fromAyah: 6,
      toAyah: 7,
    });
  });

  it("never crosses into another surah", () => {
    assert.deepEqual(nextLesson(ayat, { surah: 1, ayah: 7 }, 5), {
      surah: 108,
      fromAyah: 1,
      toAyah: 3,
    });
  });

  it("has no lesson after the last ayah, and starts again when the plan changed", () => {
    assert.equal(nextLesson(ayat, { surah: 114, ayah: 6 }, 5), null);
    const planned = ayat.filter(({ surah }) => surah === 113);
    assert.deepEqual(nextLesson(planned, { surah: 1, ayah: 7 }, 2), {
      surah: 113,
      fromAyah: 1,
      toAyah: 2,
    });
  });

  it("gives a plan's day after the one holding the last ayah, and starts again when it changed", () => {
    const days = [
      { surah: 112, fromAyah: 1, toAyah: 2 },
      { surah: 1, fromAyah: 1, toAyah: 4 },
    ];
    assert.deepEqual(nextPlanDay(days, null), days[0]);
    assert.deepEqual(nextPlanDay(days, { surah: 112, ayah: 2 }), days[1]);
    assert.equal(nextPlanDay(days, { surah: 1, ayah: 4 }), null);
    assert.deepEqual(nextPlanDay(days, { surah: 113, ayah: 1 }), days[0]);
  });

  it("cuts ayat into days as the old plans' lessons were", () => {
    const fatiha = ayat.filter(({ surah }) => surah === 1);
    assert.deepEqual(daysOf(fatiha, 3), [
      { surah: 1, fromAyah: 1, toAyah: 3 },
      { surah: 1, fromAyah: 4, toAyah: 6 },
      { surah: 1, fromAyah: 7, toAyah: 7 },
    ]);
  });
});
