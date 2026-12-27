import { describe, expect, it } from "vitest";
import {
  EMPTY_CHALLENGE,
  EMPTY_STORY,
  gapSteps,
  nextStep,
  previousStep,
  type StoryForm,
  storyGaps,
  storyDraftProblems,
} from "./add-story";
import { packageOf, secondMissionBody, storyBody, storyMissionBody } from "./story-body";
import { stepsOf } from "./story-saving";

const story: StoryForm = {
  ...EMPTY_STORY,
  title: "Asia & Sham: The lost lantern",
  arabicTitle: "آسيا وشام: الفانوس الضائع",
  mission: {
    ...EMPTY_STORY.mission,
    on: true,
    title: "Return something that isn't yours",
    does: "Find one thing to give back today.",
    competencies: ["faith", "character"],
  },
  ages: ["9-11"],
  outcomes: [
    {
      text: "Tell the truth, even when it is hard",
      arabicText: "قل الحقيقة وإن صعبت",
      competencies: ["faith", "character"],
    },
  ],
};

/** Ola's step 2 (233-243934), filled in. */
const challenge = {
  on: true,
  question: "What did Asia do with the lantern she found?",
  arabicQuestion: "ماذا فعلت آسيا بالفانوس الذي وجدته؟",
  choices: [
    { text: "She gave it back to its owner", arabicText: "أعادته إلى صاحبه" },
    { text: "She kept it for herself", arabicText: "احتفظت به لنفسها" },
  ],
  answer: 0,
};

describe("storyDraftProblems", () => {
  it("needs only a title for a draft with nothing else begun", () => {
    expect(storyDraftProblems(EMPTY_STORY)).toEqual(["title"]);
    expect(storyDraftProblems({ ...EMPTY_STORY, title: "The lost lantern" })).toEqual([]);
    expect(storyDraftProblems(story)).toEqual([]);
  });

  it("lets a challenge and a second task be on with nothing in them yet", () => {
    const on = {
      ...story,
      challenge: { ...EMPTY_CHALLENGE, on: true },
      second: { ...story.second, on: true },
    };
    expect(storyDraftProblems(on)).toEqual([]);
  });

  it("names what was begun and cannot be kept", () => {
    const mission = { ...EMPTY_STORY.mission, on: true, does: "Give one thing back." };
    expect(storyDraftProblems({ ...story, mission })).toEqual(["missionTitle"]);
    const second = { ...story.second, on: true, does: "Say thank you." };
    expect(storyDraftProblems({ ...story, second })).toEqual(["secondTitle", "secondPlanet"]);
    const asked = { ...EMPTY_CHALLENGE, on: true, question: "Why?" };
    expect(storyDraftProblems({ ...story, challenge: asked })).toEqual(["challengeChoices"]);
    expect(storyDraftProblems({ ...story, ages: [], levels: [] })).toEqual(["ages", "levels"]);
    expect(storyDraftProblems({ ...story, challenge })).toEqual([]);
  });
});

describe("the package of steps 2 and 4", () => {
  it("sends the challenge in both languages with its answer, and each outcome's competencies", () => {
    expect(packageOf({ ...story, challenge })).toEqual({
      outcomes: ["Tell the truth, even when it is hard"],
      outcomeCompetencies: [["faith", "character"]],
      vocabulary: [],
      challenge: {
        prompt: "What did Asia do with the lantern she found?",
        arabicPrompt: "ماذا فعلت آسيا بالفانوس الذي وجدته؟",
        options: [
          { text: "She gave it back to its owner", arabicText: "أعادته إلى صاحبه" },
          { text: "She kept it for herself", arabicText: "احتفظت به لنفسها" },
        ],
        answer: 0,
      },
    });
  });

  it("leaves out blank choices and outcomes, and keeps the answer on the same choice", () => {
    const pkg = packageOf({
      ...story,
      challenge: {
        ...challenge,
        choices: [{ text: "", arabicText: "" }, ...challenge.choices],
        answer: 2,
      },
      outcomes: [{ text: " ", arabicText: "", competencies: ["faith"] }, ...story.outcomes],
    });
    expect(pkg.challenge?.options.map((option) => option.text)).toEqual([
      "She gave it back to its owner",
      "She kept it for herself",
    ]);
    expect(pkg.challenge?.answer).toBe(1);
    expect(pkg.outcomes).toEqual(["Tell the truth, even when it is hard"]);
    expect(pkg.outcomeCompetencies).toEqual([["faith", "character"]]);
  });

  it("has no outcomes, and asks for none, when the story has no task", () => {
    const off = {
      ...story,
      mission: { ...story.mission, on: false },
      second: { ...story.second, on: true, does: "Say thank you." },
    };
    expect(packageOf(off)).toMatchObject({ outcomes: [], outcomeCompetencies: [] });
    expect(storyBody(off)).toMatchObject({ outcomes: [], arabic: { outcomes: [] } });
    expect(storyDraftProblems(off)).toEqual([]);
    expect(storyGaps(off, "ready")).toEqual([]);
  });

  it("sends no challenge when it is off", () => {
    expect(
      packageOf({ ...story, challenge: { ...challenge, on: false } }).challenge,
    ).toBeUndefined();
  });

  it("opens a saved package as steps 2 and 4 show it, or the story's own question before it", () => {
    const fallback = {
      question: "",
      arabicQuestion: "",
      outcomes: ["Tell the truth, even when it is hard"],
      arabicOutcomes: ["قل الحقيقة وإن صعبت"],
    };
    const opened = stepsOf(packageOf({ ...story, challenge }), fallback);
    expect(opened.challenge).toEqual(challenge);
    expect(opened.outcomes).toEqual(story.outcomes);

    const older = stepsOf(null, {
      question: "Why?",
      arabicQuestion: "لماذا؟",
      outcomes: ["Be kind"],
      arabicOutcomes: [],
    });
    expect(older.challenge).toMatchObject({ on: true, question: "Why?", arabicQuestion: "لماذا؟" });
    expect(older.challenge.choices).toHaveLength(2);
    expect(older.outcomes).toEqual([{ text: "Be kind", arabicText: "", competencies: [] }]);
    expect(stepsOf(null, fallback).challenge.on).toBe(false);
  });
});

describe("the bodies", () => {
  it("puts the story on the Story planet, for its age band and level", () => {
    expect(storyBody(story)).toEqual({
      title: "Asia & Sham: The lost lantern",
      type: "story",
      ageBand: "9-11",
      ageBands: ["9-11"],
      levels: ["beginner"],
      language: "en",
      domain: "future_skills",
      pillars: ["future_skills"],
      // The Content editor shows the question and the outcomes on the story itself
      challenge: null,
      outcomes: ["Tell the truth, even when it is hard"],
      arabic: {
        title: "آسيا وشام: الفانوس الضائع",
        challengeQuestion: null,
        outcomes: ["قل الحقيقة وإن صعبت"],
      },
    });
    expect(storyBody({ ...story, challenge })).toMatchObject({
      challenge: { question: "What did Asia do with the lantern she found?" },
      arabic: { challengeQuestion: "ماذا فعلت آسيا بالفانوس الذي وجدته؟" },
    });
  });

  it("is for several ages and levels, in their own order", () => {
    const many = { ...story, ages: ["12-14", "6-8"], levels: ["advanced", "beginner"] } as const;
    const form = { ...many, ages: [...many.ages], levels: [...many.levels] };
    expect(storyBody(form)).toMatchObject({
      ageBand: "6-8",
      ageBands: ["6-8", "12-14"],
      levels: ["beginner", "advanced"],
    });
    // The task is for the same children
    expect(storyMissionBody(form.mission, form.ages).ageBands).toEqual(["6-8", "12-14"]);
    const nobody = storyBody({ ...story, ages: [], levels: [] });
    expect(nobody).not.toHaveProperty("ageBands");
    expect(nobody).not.toHaveProperty("levels");
  });

  it("gives the story mission no day: it comes after the story", () => {
    expect(storyMissionBody(story.mission, story.ages)).toMatchObject({
      type: "task",
      domain: "future_skills",
      pillars: ["future_skills", "faith", "character"],
      taskText: "Find one thing to give back today.",
      arabic: { title: null, taskText: null },
      daily: false,
      taskDate: null,
    });
  });

  it("puts the second mission on its planet and day", () => {
    const body = secondMissionBody({
      ...story.second,
      title: "Thank someone who helped you",
      planet: "character",
      competencies: ["character", "faith"],
      date: "2026-12-22",
    });
    expect(body).toMatchObject({
      domain: "character",
      pillars: ["character", "faith"],
      taskDate: "2026-12-22",
      daily: false,
    });
  });

  it("goes through Ola's five steps in order", () => {
    expect(nextStep("story")).toBe("challenge");
    expect(nextStep("challenge")).toBe("mission");
    expect(nextStep("mission")).toBe("outcomes");
    expect(nextStep("outcomes")).toBe("preview");
    expect(nextStep("preview")).toBeNull();
    expect(previousStep("preview")).toBe("outcomes");
    expect(previousStep("story")).toBeNull();
  });

  it("lists what the story needs before review, and the steps that fill it in", () => {
    const form: StoryForm = {
      ...story,
      arabicTitle: "أسيا والفانوس",
      mission: { ...story.mission, arabicTitle: "أعد شيئًا", arabicDoes: "أعد شيئًا اليوم." },
      second: {
        ...story.mission,
        arabicTitle: "اشكر شخصًا",
        arabicDoes: "قل شكرًا لشخص واحد.",
        on: true,
        ages: ["6-8"],
        planet: "character",
        date: null,
      },
    };
    const gaps = storyGaps(form, "ready");
    expect(gaps).toEqual(["secondDate"]);
    expect(gapSteps(gaps)).toEqual(["mission"]);
    expect(gapSteps(storyGaps(EMPTY_STORY, "none"))).toEqual(["story"]);
    const begun = { ...EMPTY_STORY, mission: { ...EMPTY_STORY.mission, on: true } };
    expect(gapSteps(storyGaps(begun, "none"))).toEqual(["story", "mission", "outcomes"]);
    // Its video must be there, and ready to play
    expect(storyGaps(form, "none")).toEqual(["video", "secondDate"]);
    expect(storyGaps(form, "preparing")).toEqual(["videoReady", "secondDate"]);
    expect(storyGaps({ ...form, ages: [], levels: [] }, "ready")).toEqual([
      "ages",
      "levels",
      "secondDate",
    ]);
  });

  it("needs the challenge in both languages with its answer, and a competency for each outcome", () => {
    const ready = {
      ...story,
      arabicTitle: "أسيا والفانوس",
      mission: { ...story.mission, arabicTitle: "أعد شيئًا", arabicDoes: "أعد شيئًا اليوم." },
    };
    expect(storyGaps({ ...ready, challenge }, "ready")).toEqual([]);
    expect(
      storyGaps(
        {
          ...ready,
          challenge: {
            ...challenge,
            arabicQuestion: "",
            choices: [challenge.choices[0]!, { text: "She kept it", arabicText: "" }],
            answer: null,
          },
          outcomes: [{ text: "Be kind", arabicText: "", competencies: [] }],
        },
        "ready",
      ),
    ).toEqual([
      "challengeArabicQuestion",
      "challengeArabicChoices",
      "challengeAnswer",
      "outcomesArabic",
      "outcomeCompetencies",
    ]);
  });
});
