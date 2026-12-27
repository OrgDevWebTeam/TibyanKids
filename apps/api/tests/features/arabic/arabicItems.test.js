// The content file's checks for the sentences (arabicItems.js): what the AI sentence check takes,
// and a gap that its word fills.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ARABIC } from "../../../src/features/arabic/services/arabicItems.js";
import { arabicFileSchema } from "../../../src/features/arabic/services/arabicFile.js";
import { gapSentence } from "../../../src/features/arabic/services/arabicQuestions.js";

/** The real file with its first sentence changed. */
function withSentence(changes) {
  const file = structuredClone(ARABIC);
  file.sentences[0] = { ...file.sentences[0], ...changes };
  return file;
}

const problems = (file) => arabicFileSchema.safeParse(file).error?.issues.map((i) => i.message);

describe("the Arabic content's sentences", () => {
  it("accepts the file as it is", () => {
    assert.equal(arabicFileSchema.safeParse(structuredClone(ARABIC)).success, true);
  });

  it("refuses a gap that its word does not fill", () => {
    assert.deepEqual(problems(withSentence({ gap: 0 })), ["S-BAYT: the gap is not W-BAYT"]);
    assert.deepEqual(problems(withSentence({ gap: 7 })), ["S-BAYT: the gap is not W-BAYT"]);
    assert.deepEqual(problems(withSentence({ wordCode: "W-NOPE" })), [
      "S-BAYT: unknown word W-NOPE",
    ]);
  });

  it("lets the alif of a tanween fath follow the word (كِتَابًا)", () => {
    const kitab = ARABIC.sentences.find((s) => s.code === "S-KITAB");
    assert.equal(kitab.sentence.split(" ")[kitab.gap], "كِتَابًا");
  });

  it("refuses what the AI sentence check cannot take", () => {
    for (const sentence of [
      "بَيْتٌ",
      "أَسْكُنُ  فِي بَيْتٍ",
      "أَسْكُنُ فِي بَيْتٍ.",
      "I live in a house",
      Array(9).fill("بَيْتٌ").join(" "),
    ]) {
      assert.ok(problems(withSentence({ sentence })).length > 0, sentence);
    }
  });

  it("finds a sentence from its gap question's code, as text", () => {
    assert.equal(gapSentence("Q-GAP-QALAM").code, "S-QALAM");
    assert.equal(gapSentence("Q-HEAR-BA"), undefined);
    assert.equal(gapSentence(["Q-GAP-QALAM"]).code, "S-QALAM");
  });
});
