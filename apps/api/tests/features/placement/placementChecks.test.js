// The checks of the placement bank (docs/contracts/placement-items.md): one item when it is saved, and
// the whole bank before it is released.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { BANK_NEEDS, bankProblems } from "../../../src/features/placement/services/bankHealth.js";
import { nextItem } from "../../../src/features/placement/services/placementFlow.js";
import {
  PLACEMENT,
  SEED,
  bankFor,
  buildBank,
} from "../../../src/features/placement/services/placementItems.js";
import { itemFacts, itemIssues } from "../../../src/features/placement/services/placementFile.js";

const seedItem = (code) => structuredClone(PLACEMENT.items.find((item) => item.code === code));
const bodyOf = (item) => {
  const body = { ...item };
  delete body.code;
  return body;
};
const paths = (issues) => issues.map(({ path }) => path.join("."));

/** The seed as a bank's parts, to change one thing at a time. */
const seedParts = () => ({
  readingPrompts: [structuredClone(PLACEMENT.readingPrompt)],
  items: structuredClone(PLACEMENT.items),
  passages: structuredClone(PLACEMENT.passages),
});
const codesOf = (problems) => problems.map(({ code }) => code);

describe("one placement item", () => {
  it("accepts every item, passage and the reading prompt of the seed", () => {
    for (const item of PLACEMENT.items) {
      assert.deepEqual(itemIssues("question", item.code, bodyOf(item)), [], item.code);
    }
    for (const passage of PLACEMENT.passages) {
      assert.deepEqual(itemIssues("passage", passage.code, bodyOf(passage)), [], passage.code);
    }
    assert.deepEqual(itemIssues("reading_prompt", "READING-PROMPT", PLACEMENT.readingPrompt), []);
  });

  it("says which field is wrong, for every kind", () => {
    const refused = (code, change, type = "question") => {
      const item = code === "QP-FALAQ" ? PLACEMENT.passages[0] : seedItem(code);
      const body = structuredClone(bodyOf(item));
      change(body);
      return paths(itemIssues(type, item.code, body));
    };
    // Arabic choice
    assert.ok(refused("AR-L-1", (b) => (b.answer = "z")).includes("answer"));
    assert.ok(refused("AR-L-1", (b) => (b.choices[1].id = b.choices[0].id)).includes("choices"));
    assert.ok(refused("AR-L-1", (b) => (b.prompt.en = "")).includes("prompt.en"));
    assert.ok(refused("AR-L-1", (b) => (b.ageBands = [])).includes("ageBands"));
    assert.ok(refused("AR-L-1", (b) => (b.kind = "essay")).includes("kind"));
    // Listen and circle: a letter with a recording
    assert.ok(
      refused("AR-L-2", (b) => (b.letterAudio.code = "L-NOPE")).includes("letterAudio.code"),
    );
    // A word to read
    assert.ok(refused("AR-R-1", (b) => (b.expected = "قَمَر قَمَر")).includes("expected"));
    // A question about an ayah: one of the reference ayat, never its text, the answer one of its words
    assert.ok(refused("QC-E-1", (b) => (b.ayah = { surah: 2, ayah: 1 })).includes("ayah"));
    assert.ok(refused("QC-E-1", (b) => (b.text = "قُلْ")).length > 0);
    assert.ok(refused("QC-E-1", (b) => (b.answer = "a")).includes("answer"));
    // A passage
    assert.ok(refused("QP-FALAQ", (b) => (b.ayat = [1, 3]), "passage").includes("ayat"));
    assert.ok(refused("QP-FALAQ", (b) => (b.ayat = [6]), "passage").includes("ayat"));
    // The reading prompt
    assert.ok(paths(itemIssues("reading_prompt", "READING-PROMPT", { ar: "اقرأ" })).includes("en"));
  });

  it("keeps the code out of the body", () => {
    const item = seedItem("AR-L-1");
    assert.deepEqual(paths(itemIssues("question", item.code, item)), ["code"]);
    assert.equal(itemIssues("question", "bad code", bodyOf(item)).length > 0, true);
  });

  it("gives what the lists filter by", () => {
    assert.deepEqual(itemFacts("question", bodyOf(seedItem("QC-E-1"))), {
      track: "quran",
      kind: "choice",
      step: "quran_circle",
      difficulty: "easy",
      ageBands: ["6-8", "9-11", "12-14"],
      ayat: [{ surah: 114, ayah: 2 }],
    });
    const passage = itemFacts("passage", bodyOf(PLACEMENT.passages[0]));
    assert.equal(passage.step, "passage");
    assert.deepEqual(
      passage.ayat,
      [1, 2, 3].map((ayah) => ({ surah: 113, ayah })),
    );
  });
});

describe("the whole placement bank", () => {
  it("the seed has nothing that stops it", () => {
    assert.deepEqual(bankProblems(seedParts()), []);
  });

  it("needs enough items for each rule, in every age band", () => {
    for (const { need, ...rule } of BANK_NEEDS) {
      const parts = seedParts();
      const matching = parts.items.filter((item) =>
        Object.entries(rule).every(([key, value]) => item[key] === value),
      );
      // One fewer than needed, for ages 6-8 only
      for (const item of matching.slice(need - 1)) {
        item.ageBands = item.ageBands.filter((band) => band !== "6-8");
      }
      const problems = bankProblems(parts);
      assert.equal(problems.length, 1, JSON.stringify(rule));
      assert.deepEqual(
        { ...problems[0], message: undefined },
        {
          code: "too_few",
          field: null,
          ...rule,
          ageBand: "6-8",
          need,
          have: need - 1,
          message: undefined,
        },
      );
    }
  });

  it("needs a passage and exactly one reading prompt", () => {
    assert.ok(codesOf(bankProblems({ ...seedParts(), passages: [] })).includes("too_few"));
    for (const readingPrompts of [[], [PLACEMENT.readingPrompt, PLACEMENT.readingPrompt]]) {
      assert.deepEqual(codesOf(bankProblems({ ...seedParts(), readingPrompts })), [
        "reading_prompt",
      ]);
    }
  });

  it("refuses a code twice, even an ayah of a passage's", () => {
    const parts = seedParts();
    parts.items.push(structuredClone(parts.items[0]));
    assert.deepEqual(codesOf(bankProblems(parts)), ["duplicate_code"]);

    const clash = seedParts();
    clash.items.find(({ code }) => code === "AR-W-3").code = "QP-FALAQ-1";
    assert.deepEqual(codesOf(bankProblems(clash)), ["duplicate_code"]);
  });

  it("refuses an ayah in both a circle question and a passage", () => {
    const parts = seedParts();
    const passage = parts.passages.find(({ surah }) => surah === 113);
    passage.surah = 114;
    passage.ayat = [1, 2, 3];
    const problems = bankProblems(parts);
    assert.ok(problems.every(({ code }) => code === "shared_ayah"));
    assert.deepEqual(
      problems.map(({ codes }) => codes),
      [
        ["QC-E-1", passage.code],
        ["QC-H-2", passage.code],
      ],
    );
  });

  it("refuses an item that is wrong on its own", () => {
    const parts = seedParts();
    parts.items[0].answer = "z";
    const [problem] = bankProblems(parts);
    assert.equal(problem.code, "item_invalid");
    assert.equal(problem.itemCode, parts.items[0].code);
    assert.equal(problem.field, "body.answer");
  });
});

describe("a bank as the test reads it", () => {
  it("is the seed file, item for item", () => {
    assert.deepEqual(SEED.items, PLACEMENT.items);
    assert.equal(SEED.readingPrompt, PLACEMENT.readingPrompt);
    assert.deepEqual(
      SEED.passages.map(({ code, ayat }) => [code, ayat.map((item) => item.code)]),
      PLACEMENT.passages.map(({ code, ayat }) => [code, ayat.map((ayah) => `${code}-${ayah}`)]),
    );
  });

  it("knows what was asked by its code, from another copy of the same bank", () => {
    // A bank read again from the database is a new copy: the test must not ask the same item twice
    const copy = buildBank(structuredClone(PLACEMENT));
    const [firstLetters] = bankFor(SEED, "arabic", "9-11", { canListen: true }).items;
    const asked = [{ item: firstLetters, done: true, correct: false }];
    const next = nextItem(
      { track: "arabic", asked },
      bankFor(copy, "arabic", "9-11", { canListen: true }),
    );
    assert.notEqual(next.code, firstLetters.code);
  });
});
