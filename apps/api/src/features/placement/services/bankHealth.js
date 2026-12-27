// What the whole placement bank needs before children can be given it (docs/contracts/placement-items.md):
// every item right on its own, codes that are different, no ayah in both a circle question and a
// passage, and enough items in each track, step, difficulty and age band for placementFlow.js to run.
// Pure: no database. placementBank.js checks a release with it before it is made.
import { AGE_BANDS } from "../../../shared/constants.js";
import { sameCodes, sharedAyat, itemIssues } from "./placementItems.js";

/**
 * What placementFlow.js draws, for each age band. Letters: two questions that need no recording, so
 * the test runs where the letter recordings are not set up (LETTER_AUDIO_DIR).
 */
export const BANK_NEEDS = Object.freeze([
  { track: "arabic", step: "letters", kind: "choice", need: 2 },
  { track: "arabic", step: "words", need: 2 },
  { track: "arabic", step: "reading", difficulty: "hard", need: 2 },
  { track: "arabic", step: "reading", difficulty: "spare", need: 1 },
  { track: "quran", step: "quran_circle", difficulty: "easy", need: 2 },
  { track: "quran", step: "quran_circle", difficulty: "hard", need: 1 },
]);

const describe = ({ track, step, kind, difficulty }) =>
  [track, step, kind, difficulty].filter(Boolean).join(" ");

/**
 * Everything that stops a bank from being given to children; an empty list means it can be.
 * bank: { readingPrompts: [words], items: [question], passages: [passage] }, each item with its code.
 */
export function bankProblems({ readingPrompts, items, passages }) {
  const problems = [];

  // Each item on its own, as when it was saved
  const check = (type, item) => {
    const { code, ...body } = item;
    for (const issue of itemIssues(type, code, body)) {
      problems.push({
        code: "item_invalid",
        field: ["body", ...issue.path].join("."),
        itemCode: code,
        message: `${code}: ${issue.message}`,
      });
    }
  };
  items.forEach((item) => check("question", item));
  passages.forEach((passage) => check("passage", passage));

  if (readingPrompts.length !== 1) {
    problems.push({
      code: "reading_prompt",
      field: null,
      have: readingPrompts.length,
      message: `The bank needs exactly one reading prompt, not ${readingPrompts.length}`,
    });
  }

  for (const itemCode of sameCodes(items, passages)) {
    problems.push({
      code: "duplicate_code",
      field: "code",
      itemCode,
      message: `Two items have the code ${itemCode}`,
    });
  }

  for (const { question, passage, surah, ayah } of sharedAyat(items, passages)) {
    problems.push({
      code: "shared_ayah",
      field: "body.ayah",
      itemCode: question,
      codes: [question, passage],
      surah,
      ayah,
      message: `${question} and the passage ${passage} both use ayah ${surah}:${ayah}`,
    });
  }

  if (!passages.length) {
    problems.push({
      code: "too_few",
      field: null,
      type: "passage",
      need: 1,
      have: 0,
      message: "The bank needs at least one passage",
    });
  }

  for (const ageBand of AGE_BANDS) {
    for (const { need, ...rule } of BANK_NEEDS) {
      const have = items.filter(
        (item) =>
          item.ageBands?.includes(ageBand) &&
          Object.entries(rule).every(([key, value]) => item[key] === value),
      ).length;
      if (have < need) {
        problems.push({
          code: "too_few",
          field: null,
          ...rule,
          ageBand,
          need,
          have,
          message: `Ages ${ageBand} need at least ${need} ${describe(rule)} item(s), and have ${have}`,
        });
      }
    }
  }
  return problems;
}
