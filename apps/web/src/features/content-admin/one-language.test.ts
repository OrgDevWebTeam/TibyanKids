import { describe, expect, it } from "vitest";
import { EMPTY_MISSION, missionProblems } from "./add-content";
import { EMPTY_PLANET } from "./add-planet";
import { EMPTY_STORY, storyDraftProblems, storyGaps } from "./add-story";
import {
  type FormWords,
  type Known,
  MISSION_WORDS,
  PLANET_WORDS,
  STORY_WORDS,
  filled,
  halfWritten,
  mirrored,
  onSide,
  remember,
  untranslated,
} from "./one-language";

// The author writes one language and the translator the other (synthetic data).

const pair = (en: string, ar: string, max = 500) => ({ en, ar, max });

describe("what is translated", () => {
  const known: Known = new Map();
  remember(known, "Kindness", "اللطف");
  remember(known, "Kindness", "لطف");

  it("asks once for each new text, and never for an empty one", () => {
    const pairs = [pair("Kindness", ""), pair(" Smile ", ""), pair("Smile", ""), pair(" ", "")];
    expect(untranslated(pairs, "en", known)).toEqual(["Smile"]);
  });

  it("keeps a reviewer's wording, and drops one whose text changed", () => {
    expect(filled([pair("Kindness", "لطف")], "en", known)[0]?.ar).toBe("لطف");
    expect(filled([pair("Kindness", "شيء قديم")], "en", known)[0]?.ar).toBe("اللطف");
    expect(filled([pair("Changed", "لطف")], "en", known)[0]?.ar).toBe("");
    expect(filled([pair("", "لطف")], "en", known)[0]?.ar).toBe("");
  });

  it("never goes over what the API keeps", () => {
    expect(filled([pair("Kindness", "", 3)], "en", known)[0]?.ar).toBe("الل");
  });

  it("shows both languages when a text is only in the other one", () => {
    expect(halfWritten([pair("", "لطف")], "en")).toBe(true);
    expect(halfWritten([pair("Kindness", "")], "en")).toBe(false);
  });
});

describe("each form's texts", () => {
  const survives = <Form>(words: FormWords<Form>, form: Form) => {
    const marked = words.read(form).map((item, at) => ({ ...item, en: `en${at}`, ar: `ar${at}` }));
    const again = words.read(words.write(form, marked));
    expect(again).toEqual(marked);
  };

  it("go out and come back in the same place", () => {
    survives(MISSION_WORDS, EMPTY_MISSION);
    survives(PLANET_WORDS, EMPTY_PLANET);
    survives(STORY_WORDS, EMPTY_STORY);
  });
});

describe("what is missing in one language", () => {
  it("asks only for the language that shows", () => {
    const form = {
      ...EMPTY_MISSION,
      arabicTitle: "ابتسم",
      planet: "faith" as const,
      dates: ["2026-12-22"],
    };
    const missing = missionProblems(mirrored(form, MISSION_WORDS, "ar"));
    expect(onSide(missing, "ar")).toEqual(["arabicTask"]);
    // A draft needs a title: the one being written
    expect(onSide(["title"], "ar")).toEqual(["arabicTitle"]);
  });

  it("lets an Arabic story go on without English", () => {
    const mission = { ...EMPTY_STORY.mission, on: true };
    const form = { ...EMPTY_STORY, mission, arabicTitle: "الفانوس" };
    expect(storyDraftProblems(mirrored(form, STORY_WORDS, "ar"))).toEqual([]);
    const gaps = onSide(storyGaps(mirrored(form, STORY_WORDS, "ar"), "ready"), "en");
    expect(gaps).toEqual(["missionTitle", "missionDoes", "outcomes"]);
  });
});
