// The lesson of the day's ayat (src/quran/quranLessons.js)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lessonSize, nextLesson } from "../../src/quran/quranLessons.js";
import { AYAT } from "../../src/quran/referenceAyat.js";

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

  it("has five ayat when the plan does not say", () => {
    assert.equal(lessonSize(null), 5);
    assert.equal(lessonSize({ ayatPerLesson: undefined }), 5);
    assert.equal(lessonSize({ ayatPerLesson: 2 }), 2);
  });
});
