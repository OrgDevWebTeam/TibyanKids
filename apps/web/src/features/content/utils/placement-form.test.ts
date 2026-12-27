import { describe, expect, it } from "vitest";
import {
  bodyOf,
  consecutive,
  emptyForm,
  formErrors,
  formOf,
  kindOf,
  missingFields,
  problemText,
  withChoice,
  withoutChoice,
} from "./placement-form";
import {
  fieldErrors,
  filterQuery,
  problemsIn,
  wroteIt,
} from "@/features/content/api/placement-items-api";
import type { PlacementVersion, QuestionBody } from "@/features/content/api/placement-items-api";

// Items of the seed (packages/contracts/data/placement_items.json), without their code
const LETTER: QuestionBody = {
  track: "arabic",
  ageBands: ["6-8", "9-11", "12-14"],
  kind: "choice",
  step: "letters",
  difficulty: "easy",
  prompt: { ar: "أيُّ كلمةٍ تبدأ بالحرف الذي تبدأ به هذه الكلمة؟", en: "Which word starts…?" },
  text: "بَيْت",
  choices: [
    { id: "a", ar: "تَمْر", en: "تَمْر" },
    { id: "b", ar: "نَجْم", en: "نَجْم" },
    { id: "c", ar: "بَاب", en: "بَاب" },
  ],
  answer: "c",
};
const COUNT: QuestionBody = {
  track: "quran",
  ageBands: ["6-8", "9-11", "12-14"],
  kind: "choice",
  step: "quran_circle",
  difficulty: "easy",
  prompt: { ar: "كم كلمةً في هذه الآية؟", en: "How many words are in this ayah?" },
  ayah: { surah: 1, ayah: 2 },
  choices: [
    { id: "a", ar: "٣", en: "3" },
    { id: "b", ar: "٤", en: "4" },
  ],
  answer: "b",
};
const LISTEN: QuestionBody = {
  track: "arabic",
  ageBands: ["6-8"],
  kind: "listen_choice",
  step: "letters",
  difficulty: "easy",
  prompt: { ar: "لنستمع. أيُّ حرفٍ هذا؟", en: "Listen. Which letter do you hear?" },
  letterAudio: { code: "L-KHA", kind: "sound" },
  choices: [
    { id: "a", ar: "ح", en: "ح" },
    { id: "b", ar: "خ", en: "خ" },
  ],
  answer: "b",
};
const WORD: QuestionBody = {
  track: "arabic",
  ageBands: ["9-11", "12-14"],
  kind: "read_word",
  step: "reading",
  difficulty: "spare",
  prompt: { ar: "لنقرأ هذه الكلمة بصوتنا", en: "Read this word out loud" },
  expected: "حِصَان",
};
const PASSAGE = { surah: 113, ayat: [1, 2, 3], qalqala: ["الْفَلَقِ", "خَلَقَ"], phase: 1 };

describe("the placement item form", () => {
  it("gives back the same body for every kind of saved item", () => {
    for (const [type, body] of [
      ["question", LETTER],
      ["question", COUNT],
      ["question", LISTEN],
      ["question", WORD],
      ["passage", PASSAGE],
      ["reading_prompt", { ar: "لنقرأ", en: "Read" }],
    ] as const) {
      expect(bodyOf(formOf({ type, code: "X-1", body }))).toEqual(body);
    }
  });

  it("knows each kind of item", () => {
    expect(kindOf("question", LETTER)).toBe("arabic_choice");
    expect(kindOf("question", LISTEN)).toBe("arabic_listen");
    expect(kindOf("question", WORD)).toBe("arabic_read");
    expect(kindOf("question", COUNT)).toBe("quran_circle");
    expect(kindOf("passage", PASSAGE)).toBe("passage");
    expect(kindOf("reading_prompt", { ar: "a", en: "b" })).toBe("reading_prompt");
  });

  it("writes the English of a choice as its Arabic when both are the same", () => {
    const letter = formOf({ type: "question", code: "AR-L-1", body: LETTER });
    expect(letter.sameChoices).toBe(true);
    const count = formOf({ type: "question", code: "QC-E-2", body: COUNT });
    expect(count.sameChoices).toBe(false);

    const typed = { ...letter, choices: [{ id: "a", ar: " دار ", en: "old" }, ...letter.choices] };
    const body = bodyOf(typed) as QuestionBody;
    expect(body.choices?.[0]).toEqual({ id: "a", ar: "دار", en: "دار" });
  });

  it("letters the choices in their order and keeps the answer on its choice", () => {
    const form = formOf({ type: "question", code: "AR-L-1", body: LETTER });
    const fewer = { ...form, ...withoutChoice(form, 0) };
    const body = bodyOf(fewer) as QuestionBody;
    expect(body.choices?.map(({ id }) => id)).toEqual(["a", "b"]);
    expect(body.answer).toBe("b");

    // Removing the right choice clears the answer, and two choices are the fewest
    expect(withoutChoice(form, 2).answer).toBe("");
    expect(withoutChoice({ ...form, choices: form.choices.slice(0, 2) }, 0)).toEqual({});
  });

  it("adds a choice with an unused id, up to six", () => {
    const three = withChoice([{ id: "b", ar: "", en: "" }]);
    expect(three.map(({ id }) => id)).toEqual(["b", "a"]);
    const six = Array.from({ length: 6 }, (_, i) => ({ id: "abcdef"[i]!, ar: "", en: "" }));
    expect(withChoice(six)).toHaveLength(6);
  });

  it("lists what is missing as paths of the body", () => {
    expect(missingFields(emptyForm("arabic_choice"), { isNew: true })).toEqual([
      "code",
      "prompt.ar",
      "prompt.en",
      "text",
      "choices.0.ar",
      "choices.1.ar",
      "choices.2.ar",
      "choices.3.ar",
      "answer",
    ]);
    expect(missingFields(emptyForm("quran_circle"), { isNew: false })).toContain("choices.0.en");
    expect(missingFields(emptyForm("arabic_listen"), { isNew: false })).toContain(
      "letterAudio.code",
    );
    expect(missingFields(emptyForm("arabic_read"), { isNew: false })).toContain("expected");
    expect(missingFields(emptyForm("reading_prompt"), { isNew: true })).toEqual(["ar", "en"]);
    expect(missingFields(emptyForm("passage"), { isNew: false })).toEqual(["surah", "ayat"]);
    const gap = { ...emptyForm("passage"), surah: 113, ayat: [1, 3] };
    expect(missingFields(gap, { isNew: false })).toEqual(["ayat"]);
    const none = formOf({ type: "question", code: "AR-L-1", body: { ...LETTER, ageBands: [] } });
    expect(missingFields(none, { isNew: false })).toEqual(["ageBands"]);
  });

  it("starts the reading prompt with its one code", () => {
    expect(emptyForm("reading_prompt").code).toBe("READING-PROMPT");
    expect(missingFields({ ...emptyForm("passage"), code: "qp-x" }, { isNew: true })).toContain(
      "code",
    );
  });

  it("finds ayat that follow each other, in any order", () => {
    expect(consecutive([3, 1, 2])).toBe(true);
    expect(consecutive([1, 3])).toBe(false);
  });
});

describe("the placement items API's answers", () => {
  it("puts the API's errors on the form's fields", () => {
    const errors = fieldErrors({
      errors: [
        { field: "body.choices.1.ar", message: "Too short" },
        { field: "body.choices.1.ar", message: "Second" },
        { field: "code", message: "Taken" },
        { nothing: true },
      ],
    });
    expect(formErrors(errors)).toEqual({ "choices.1.ar": "Too short", code: "Taken" });
    expect(fieldErrors(undefined)).toEqual({});
    expect(problemsIn({ problems: [{ code: "too_few", message: "x" }] })).toHaveLength(1);
    expect(problemsIn({})).toEqual([]);
  });

  it("asks for the filters that are set", () => {
    expect(filterQuery({})).toBe("");
    expect(filterQuery({ q: " qc ", status: "in_review", track: "quran" })).toBe(
      "?track=quran&status=in_review&q=qc",
    );
  });

  it("tells who wrote a version", () => {
    const version = {
      createdBy: { id: "u1", name: "Ola" },
      updatedBy: { id: "u2", name: "Sami" },
    } as PlacementVersion;
    expect(wroteIt(version, "u1")).toBe(true);
    expect(wroteIt(version, "u2")).toBe(true);
    expect(wroteIt(version, "u3")).toBe(false);
    expect(wroteIt({ ...version, createdBy: null, updatedBy: null }, undefined)).toBe(false);
  });

  it("writes each problem in the team's words, and the API's for an unknown one", () => {
    const words = {
      too_few: "Ages {ageBand} need {need} {what}, and have {have}",
      no_passage: "The bank needs a passage",
      shared_ayah: "{codes} share ayah {surah}:{ayah}",
    };
    const band = (value: string) => "B" + value;
    const what = () => "Arabic words";
    expect(
      problemText(
        { code: "too_few", message: "", step: "words", ageBand: "6-8", need: 2, have: 1 },
        words,
        band,
        what,
      ),
    ).toBe("Ages B6-8 need 2 Arabic words, and have 1");
    expect(problemText({ code: "too_few", message: "" }, words, band, what)).toBe(
      "The bank needs a passage",
    );
    expect(
      problemText(
        { code: "shared_ayah", message: "", codes: ["QC-1", "QP-X"], surah: 1, ayah: 2 },
        words,
        band,
        what,
      ),
    ).toBe("QC-1, QP-X share ayah 1:2");
    expect(problemText({ code: "new_one", message: "From the API" }, words, band, what)).toBe(
      "From the API",
    );
  });
});
