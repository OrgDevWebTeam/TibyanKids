// The Arabic planet's day rules (src/features/arabic/services/arabicDay.js)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PER_DAY,
  TRIES,
  arabicLevelFor,
  isFinished,
  itemsOfTheDay,
  nextSet,
} from "../../../src/features/arabic/services/arabicDay.js";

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

  it("has 3 letters, 5 words or 5 sentences in a set", () => {
    assert.deepEqual(PER_DAY, { letters: 3, words: 5, sentences: 5 });
  });

  it("opens the next set as soon as one is finished, whole, up to the last", () => {
    const sets = [
      ["a", "b", "c"],
      ["d", "e"],
    ];
    assert.deepEqual(nextSet(sets, new Set()), ["a", "b", "c"]);
    assert.deepEqual(nextSet(sets, new Set(["a", "c"])), ["a", "b", "c"]);
    assert.deepEqual(nextSet(sets, new Set(["a", "b", "c"])), ["d", "e"]);
    assert.deepEqual(nextSet(sets, new Set(["a", "b", "c", "d", "e"])), []);
  });

  it("takes the first set with items not finished before today, without the finished ones", () => {
    const days = [
      ["a", "b", "c"],
      ["d", "e"],
    ];
    assert.deepEqual(itemsOfTheDay(days, new Set()), ["a", "b", "c"]);
    assert.deepEqual(itemsOfTheDay(days, new Set(["a", "c"])), ["b"]);
    assert.deepEqual(itemsOfTheDay(days, new Set(["a", "b", "c", "d"])), ["e"]);
    assert.deepEqual(itemsOfTheDay(days, new Set(["a", "b", "c", "d", "e"])), []);
  });

  it("finishes a word read right, or read three times", () => {
    assert.equal(TRIES, 3);
    assert.equal(isFinished({ accepted: true, tries: 1 }), true);
    assert.equal(isFinished({ accepted: false, tries: 2 }), false);
    assert.equal(isFinished({ accepted: false, tries: 3 }), true);
  });
});
