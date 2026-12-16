// The Arabic planet's day rules (src/arabic/arabicDay.js)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PER_DAY,
  TRIES,
  arabicLevelFor,
  isFinished,
  itemsOfTheDay,
} from "../../src/arabic/arabicDay.js";

describe("the Arabic planet's day", () => {
  it("maps the placement level 0 to 5 as the Quran planet does", () => {
    assert.equal(arabicLevelFor(undefined), null);
    assert.equal(arabicLevelFor(null), null);
    assert.deepEqual([0, 1, 2, 3, 4, 5].map(arabicLevelFor), [
      "letters",
      "letters",
      "words",
      "words",
      "sentences",
      "sentences",
    ]);
  });

  it("learns 3 letters, 5 words or 5 sentences a day", () => {
    assert.deepEqual(PER_DAY, { letters: 3, words: 5, sentences: 5 });
  });

  it("takes the first items not finished before today, in order", () => {
    const codes = ["a", "b", "c", "d", "e"];
    assert.deepEqual(itemsOfTheDay(codes, new Set(), 3), ["a", "b", "c"]);
    assert.deepEqual(itemsOfTheDay(codes, new Set(["a", "c"]), 3), ["b", "d", "e"]);
    assert.deepEqual(itemsOfTheDay(codes, new Set(["a", "b", "c", "d"]), 3), ["e"]);
    assert.deepEqual(itemsOfTheDay(codes, new Set(codes), 3), []);
  });

  it("finishes a word read right, or read three times", () => {
    assert.equal(TRIES, 3);
    assert.equal(isFinished({ accepted: true, tries: 1 }), true);
    assert.equal(isFinished({ accepted: false, tries: 2 }), false);
    assert.equal(isFinished({ accepted: false, tries: 3 }), true);
  });
});
