// The optional sound, passage and letter questions the content team can add to the two files
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ARABIC, arabicFileSchema, itemsForApp } from "../../src/arabic/arabicItems.js";
import { PLACEMENT, forChild, placementFileSchema } from "../../src/placement/placementItems.js";
import { contentProblems } from "../../src/content/contentProblems.js";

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
    const [item] = PLACEMENT.items;
    const shown = forChild({ ...item, passage: words, audioUrl: sound });
    assert.deepEqual([shown.passage, shown.audioUrl], [words, sound]);
    assert.equal("answer" in shown, false);
    assert.equal("passage" in forChild(item), false);
  });

  it("a placement question can have a passage and a sound", () => {
    const [first, ...rest] = structuredClone(PLACEMENT.items);
    const items = (extra) => ({ ...PLACEMENT, items: [{ ...first, ...extra }, ...rest] });
    assert.ok(placementFileSchema.safeParse(items({ passage: words, audioUrl: sound })).success);
    assert.equal(placementFileSchema.safeParse(items({ audioUrl: "x" })).success, false);
  });

  it("a Future skills story needs its video before it is published", () => {
    const story = { type: "story", domain: "future_skills", competencies: ["x"] };
    const codes = (content, step) => contentProblems(content, step).map((item) => item.code);
    assert.ok(codes(story, "publish").includes("video_missing"));
    assert.ok(!codes(story, "submit").includes("video_missing"));
    assert.ok(
      !codes({ ...story, material: { format: "video" } }, "publish").includes("video_missing"),
    );
    assert.ok(!codes({ ...story, domain: "character" }, "publish").includes("video_missing"));
  });
});
