// The daily planner's rules (BE-04), as a pure function
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  planDay,
  nextAyah,
  ayahToReview,
  weekdayOf,
  RULES,
  RULES_VERSION,
  MAX_ITEMS_BY_AGE_BAND,
} from "../../../src/features/tasks/services/planDay.js";
import { AYAT } from "../../../src/features/quran/services/referenceAyat.js";

const SUNDAY = "2026-11-29";
const MONDAY = "2026-11-30";
// The oldest band keeps every item, so the rules can be tested one by one
const OLDEST = "12-14";
const mistake = (surah, ayah, count, wordIndex = 0) => ({ surah, ayah, wordIndex, count });
const last = (index, decision) => ({ surah: AYAT[index].surah, ayah: AYAT[index].ayah, decision });
const pos = ({ surah, ayah }) => ({ surah, ayah });
const rules = (plan) => plan.items.map((item) => item.reasonRule);

describe("the daily planner rules (BE-04)", () => {
  it("knows the day of the week of a date", () => {
    assert.equal(weekdayOf(SUNDAY), 0);
    assert.equal(weekdayOf(MONDAY), 1);
  });

  describe("the next ayah", () => {
    it("is the first ayah for a child with no attempts", () => {
      assert.deepEqual(pos(nextAyah(null)), pos(AYAT[0]));
    });
    it("moves on after an accepted ayah", () => {
      assert.deepEqual(pos(nextAyah(last(3, "accepted"))), pos(AYAT[4]));
    });
    it("stays on the ayah after an error or an unsure result", () => {
      assert.deepEqual(pos(nextAyah(last(3, "error"))), pos(AYAT[3]));
      assert.deepEqual(pos(nextAyah(last(3, "uncertain"))), pos(AYAT[3]));
    });
    it("stays on the last ayah after it is accepted", () => {
      const end = AYAT.length - 1;
      assert.deepEqual(pos(nextAyah(last(end, "accepted"))), pos(AYAT[end]));
    });
  });

  it("reviews the ayah with the most repeated mistakes, all its words together", () => {
    assert.equal(ayahToReview([]), null);
    // 1:2 has 2 + 2 = 4, 1:5 has 3
    assert.deepEqual(ayahToReview([mistake(1, 5, 3), mistake(1, 2, 2, 1), mistake(1, 2, 2, 4)]), {
      surah: 1,
      ayah: 2,
      count: 4,
    });
    // More mistakes win over an earlier ayah
    assert.deepEqual(pos(ayahToReview([mistake(1, 2, 2), mistake(1, 6, 3)])), {
      surah: 1,
      ayah: 6,
    });
    // A tie goes to the earlier ayah, whatever the order
    assert.deepEqual(pos(ayahToReview([mistake(1, 5, 2), mistake(1, 3, 2)])), {
      surah: 1,
      ayah: 3,
    });
  });

  it("a new child gets the first ayah only", () => {
    const plan = planDay({ ageBand: OLDEST, date: MONDAY, weekStartsOn: 0, profile: null });
    assert.equal(plan.rulesVersion, RULES_VERSION);
    assert.deepEqual(plan.items, [
      { kind: "ayah", reasonRule: RULES.CONTINUE_QURAN, ...pos(AYAT[0]) },
    ]);
  });

  it("puts every rule in its order, each with its reason", () => {
    const plan = planDay({
      ageBand: OLDEST,
      date: SUNDAY,
      weekStartsOn: 0,
      profile: { lastAyah: last(0, "accepted"), repeatedErrors: [mistake(1, 5, 2)] },
      lessonInProgress: "lesson-a",
      arabicLevel: "words",
    });
    assert.deepEqual(plan.items, [
      { kind: "content", reasonRule: RULES.RESUME_LESSON, contentId: "lesson-a" },
      { kind: "ayah", reasonRule: RULES.REVIEW_ERRORS, surah: 1, ayah: 5 },
      { kind: "ayah", reasonRule: RULES.CONTINUE_QURAN, ...pos(AYAT[1]) },
      { kind: "arabic", reasonRule: RULES.ARABIC_DAY, level: "words" },
    ]);
  });

  it("reviews mistakes only on the first day of the week", () => {
    const profile = { lastAyah: null, repeatedErrors: [mistake(1, 5, 2)] };
    assert.ok(
      !rules(planDay({ ageBand: OLDEST, date: MONDAY, weekStartsOn: 0, profile })).includes(
        "review_errors",
      ),
    );
    assert.ok(
      rules(planDay({ ageBand: OLDEST, date: MONDAY, weekStartsOn: 1, profile })).includes(
        "review_errors",
      ),
    );
  });

  it("does not review the ayah the child recites today anyway", () => {
    const profile = { lastAyah: last(1, "error"), repeatedErrors: [mistake(1, 2, 2)] };
    assert.deepEqual(rules(planDay({ ageBand: OLDEST, date: SUNDAY, weekStartsOn: 0, profile })), [
      "continue_quran",
    ]);
  });

  it("has no Arabic day before the placement test gives a level", () => {
    const plan = planDay({ ageBand: OLDEST, date: MONDAY, weekStartsOn: 0, profile: null });
    assert.deepEqual(rules(plan), ["continue_quran"]);
    const placed = planDay({
      ageBand: OLDEST,
      date: MONDAY,
      weekStartsOn: 0,
      profile: null,
      arabicLevel: "letters",
    });
    assert.deepEqual(rules(placed), ["continue_quran", "arabic_day"]);
  });
  describe("the size of the day by age band (ADR-0008 §2)", () => {
    const fullDay = (ageBand) =>
      planDay({
        ageBand,
        date: SUNDAY,
        weekStartsOn: 0,
        profile: { lastAyah: last(0, "accepted"), repeatedErrors: [mistake(1, 5, 2)] },
        lessonInProgress: "lesson-a",
        arabicLevel: "sentences",
      });

    it("gives a younger child fewer items, keeping the first rules", () => {
      assert.deepEqual(rules(fullDay("6-8")), ["resume_lesson", "review_errors"]);
      assert.deepEqual(rules(fullDay("9-11")), [
        "resume_lesson",
        "review_errors",
        "continue_quran",
      ]);
      assert.equal(fullDay("12-14").items.length, 4);
    });

    it("never cuts a day that is already short", () => {
      for (const ageBand of Object.keys(MAX_ITEMS_BY_AGE_BAND)) {
        const plan = planDay({ ageBand, date: MONDAY, weekStartsOn: 0, profile: null });
        assert.deepEqual(rules(plan), ["continue_quran"]);
      }
    });

    it("refuses an unknown age band", () => {
      assert.throws(
        () => planDay({ ageBand: "3-5", date: MONDAY, weekStartsOn: 0, profile: null }),
        TypeError,
      );
      assert.throws(() => planDay({ date: MONDAY, weekStartsOn: 0, profile: null }), TypeError);
    });
  });
});
