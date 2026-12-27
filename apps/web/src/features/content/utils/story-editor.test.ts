import { describe, expect, it } from "vitest";
import { EMPTY_STORY } from "./add-story";
import { type EditorForm, editorProblems, editorStoryBody, hasSecond } from "./story-editor";

const form: EditorForm = {
  ...EMPTY_STORY,
  title: " Asia & Sham: The lost lantern ",
  arabicTitle: "آسيا وشام: الفانوس الضائع",
  mission: { ...EMPTY_STORY.mission, title: "Return what you borrowed" },
  question: "What should Sham do with the lantern?",
  arabicQuestion: "ماذا يجب أن تفعل شام بالفانوس؟",
  outcomes: ["Explain why we return things", "  ", " Choose the honest action "],
  saved: { outcomes: ["Choose the honest action"], arabic: ["اختر الصدق"] },
  ages: ["9-11"],
  levels: ["beginner"],
};

describe("editorProblems", () => {
  it("needs the English title of the story, and of its task once something of it is written", () => {
    expect(editorProblems(form)).toEqual([]);
    expect(editorProblems({ ...form, title: " ", mission: EMPTY_STORY.mission })).toEqual([
      "title",
    ]);
    const mission = { ...EMPTY_STORY.mission, does: "Give one thing back." };
    expect(editorProblems({ ...form, mission })).toEqual(["missionTitle"]);
  });

  it("needs a planet once the second mission has a title, in either language", () => {
    const second = { ...form, second: { ...form.second, arabicTitle: "اشكر شخصًا ساعدك" } };
    expect(hasSecond(second)).toBe(true);
    expect(editorProblems(second)).toEqual(["secondPlanet"]);
    expect(hasSecond(form)).toBe(false);
  });
});

describe("editorStoryBody", () => {
  it("keeps the question in both languages, the written outcomes and the Tags", () => {
    expect(editorStoryBody(form)).toMatchObject({
      title: "Asia & Sham: The lost lantern",
      type: "story",
      ageBand: "9-11",
      ageBands: ["9-11"],
      levels: ["beginner"],
      challenge: { question: "What should Sham do with the lantern?" },
      outcomes: ["Explain why we return things", "Choose the honest action"],
      arabic: {
        title: "آسيا وشام: الفانوس الضائع",
        challengeQuestion: "ماذا يجب أن تفعل شام بالفانوس؟",
        // This page shows only the English: the saved Arabic stays with its sentence
        outcomes: ["", "اختر الصدق"],
      },
    });
  });

  it("empties the challenge when both questions are cleared", () => {
    const body = editorStoryBody({ ...form, question: " ", arabicQuestion: "", levels: [] });
    expect(body.challenge).toBeNull();
    expect(body.arabic.challengeQuestion).toBeNull();
    expect(body).not.toHaveProperty("levels");
  });
});
