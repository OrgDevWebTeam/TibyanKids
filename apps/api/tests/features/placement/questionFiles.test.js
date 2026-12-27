// The optional sound and questions of a letter, and what the app gets of the question files
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ARABIC, itemsForApp } from "../../../src/features/arabic/services/arabicItems.js";
import { arabicFileSchema } from "../../../src/features/arabic/services/arabicFile.js";
import { PLACEMENT, forChild } from "../../../src/features/placement/services/placementItems.js";
import { contentProblems } from "../../../src/features/content/services/contentProblems.js";

const sound = "https://media.example.com/alif.mp3";
const words = { ar: "أ", en: "A" };
const question = {
  code: "Q-ALIF-1",
  prompt: words,
  audioUrl: sound,
  choices: [
    { id: "a", ...words },
    { id: "b", ...words },
  ],
  answer: "a",
};
const withLetter = (extra) => ({
  ...structuredClone(ARABIC),
  letters: [{ ...ARABIC.letters[0], ...extra }, ...ARABIC.letters.slice(1)],
});

describe("optional parts of the question files", () => {
  it("a letter can have a sound and questions", () => {
    assert.ok(arabicFileSchema.safeParse(withLetter({ audioUrl: sound })).success);
    assert.ok(arabicFileSchema.safeParse(withLetter({ questions: [question] })).success);
    for (const broken of [
      { audioUrl: "http://media.example.com/a.mp3" },
      { questions: [{ ...question, answer: "c" }] },
      { questions: [question, question] },
    ]) {
      assert.equal(arabicFileSchema.safeParse(withLetter(broken)).success, false);
    }
  });

  it("never sends an answer to the app", () => {
    for (const stage of ["letters", "meanings"]) {
      assert.doesNotMatch(JSON.stringify(itemsForApp(stage)), /answer/);
    }
    for (const item of PLACEMENT.items) {
      const shown = forChild(item, { audioUrl: sound });
      assert.ok(!("answer" in shown) && !("difficulty" in shown), item.code);
      assert.equal(shown.audioUrl, sound);
    }
  });

  it("a Future skills story needs its video before review and before it is published", () => {
    const story = { type: "story", domain: "future_skills", competencies: ["x"] };
    const codes = (content, step) => contentProblems(content, step).map((item) => item.code);
    assert.ok(codes(story, "publish").includes("video_missing"));
    assert.ok(codes(story, "submit").includes("video_missing"));
    assert.ok(
      !codes({ ...story, material: { format: "video" } }, "publish").includes("video_missing"),
    );
    assert.ok(!codes({ ...story, domain: "character" }, "publish").includes("video_missing"));
  });
});
