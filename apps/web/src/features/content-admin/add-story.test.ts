import { describe, expect, it } from "vitest";
import {
  EMPTY_CHALLENGE,
  EMPTY_STORY,
  gapSteps,
  nextStep,
  packageOf,
  previousStep,
  type StoryForm,
  stepsOf,
  secondMissionBody,
  storyBody,
  storyGaps,
  storyDraftProblems,
  storyMissionBody,
} from "./add-story";

const story: StoryForm = {
  ...EMPTY_STORY,
  title: "Asia & Sham: The lost lantern",
  arabicTitle: "آسيا وشام: الفانوس الضائع",
  mission: {
    ...EMPTY_STORY.mission,
    title: "Return something that isn't yours",
    does: "Find one thing to give back today.",
    age: "9-11",
    competencies: ["faith", "character"],
  },
  outcomes: [{ text: "Tell the truth, even when it is hard", competency: "character" }],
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
  it("always needs the story's English title", () => {
    expect(storyDraftProblems(EMPTY_STORY, "story")).toEqual(["title"]);
    expect(storyDraftProblems(story, "story")).toEqual([]);
  });

  it("asks for the missions only at the Mission step", () => {
    const noMission = { ...story, mission: EMPTY_STORY.mission };
    expect(storyDraftProblems(noMission, "story")).toEqual([]);
    expect(storyDraftProblems(noMission, "mission")).toEqual(["missionTitle"]);
  });

  it("needs a title and a planet for a second mission that is on", () => {
    const second = { ...story, second: { ...story.second, on: true } };
    expect(storyDraftProblems(second, "mission")).toEqual(["secondTitle", "secondPlanet"]);
    expect(storyDraftProblems(story, "mission")).toEqual([]);
  });

  it("keeps a challenge that is on only with its English question and two English choices", () => {
    const on = { ...story, challenge: { ...EMPTY_CHALLENGE, on: true } };
    expect(storyDraftProblems(on, "challenge")).toEqual(["challengeQuestion", "challengeChoices"]);
    // Only at its own step, and not when it is off
    expect(storyDraftProblems(on, "story")).toEqual([]);
    expect(storyDraftProblems(story, "challenge")).toEqual([]);
    expect(storyDraftProblems({ ...story, challenge }, "challenge")).toEqual([]);
  });
});

describe("the package of steps 2 and 4", () => {
  it("sends the challenge in both languages with its answer, and each outcome's competency", () => {
    expect(packageOf({ ...story, challenge })).toEqual({
      outcomes: ["Tell the truth, even when it is hard"],
      outcomeCompetencies: ["character"],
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
      outcomes: [{ text: " ", competency: "faith" }, ...story.outcomes],
    });
    expect(pkg.challenge?.options.map((option) => option.text)).toEqual([
      "She gave it back to its owner",
      "She kept it for herself",
    ]);
    expect(pkg.challenge?.answer).toBe(1);
    expect(pkg.outcomes).toEqual(["Tell the truth, even when it is hard"]);
    expect(pkg.outcomeCompetencies).toEqual(["character"]);
  });

  it("sends no challenge when it is off", () => {
    expect(
      packageOf({ ...story, challenge: { ...challenge, on: false } }).challenge,
    ).toBeUndefined();
  });

  it("opens a saved package as steps 2 and 4 show it, or the story's own question before it", () => {
    const fallback = { question: "", arabicQuestion: "", outcomes: [] };
    const opened = stepsOf(packageOf({ ...story, challenge }), fallback);
    expect(opened.challenge).toEqual(challenge);
    expect(opened.outcomes).toEqual(story.outcomes);

    const older = stepsOf(null, {
      question: "Why?",
      arabicQuestion: "لماذا؟",
      outcomes: ["Be kind"],
    });
    expect(older.challenge).toMatchObject({ on: true, question: "Why?", arabicQuestion: "لماذا؟" });
    expect(older.challenge.choices).toHaveLength(2);
    expect(older.outcomes).toEqual([{ text: "Be kind", competency: null }]);
    expect(stepsOf(null, fallback).challenge.on).toBe(false);
  });
});

describe("the bodies", () => {
  it("puts the story on the Story planet, in its mission's age band", () => {
    expect(storyBody(story)).toEqual({
      title: "Asia & Sham: The lost lantern",
      type: "story",
      ageBand: "9-11",
      level: "beginner",
      language: "en",
      domain: "future_skills",
      pillars: ["future_skills"],
      // The Content editor shows the question and the outcomes on the story itself
      challenge: null,
      outcomes: ["Tell the truth, even when it is hard"],
      arabic: { title: "آسيا وشام: الفانوس الضائع", challengeQuestion: null },
    });
    expect(storyBody({ ...story, challenge })).toMatchObject({
      challenge: { question: "What did Asia do with the lantern she found?" },
      arabic: { challengeQuestion: "ماذا فعلت آسيا بالفانوس الذي وجدته؟" },
    });
  });

  it("gives the story mission no day: it comes after the story", () => {
    expect(storyMissionBody(story.mission)).toMatchObject({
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
    const gaps = storyGaps({
      ...story,
      arabicTitle: "أسيا والفانوس",
      mission: { ...story.mission, arabicTitle: "أعد شيئًا", arabicDoes: "أعد شيئًا اليوم." },
      second: {
        ...story.mission,
        arabicTitle: "اشكر شخصًا",
        arabicDoes: "قل شكرًا لشخص واحد.",
        on: true,
        planet: "character",
        date: null,
      },
    });
    expect(gaps).toEqual(["secondDate"]);
    expect(gapSteps(gaps)).toEqual(["mission"]);
    expect(gapSteps(storyGaps(EMPTY_STORY))).toEqual(["story", "mission", "outcomes"]);
  });

  it("needs the challenge in both languages with its answer, and a competency for each outcome", () => {
    const ready = {
      ...story,
      arabicTitle: "أسيا والفانوس",
      mission: { ...story.mission, arabicTitle: "أعد شيئًا", arabicDoes: "أعد شيئًا اليوم." },
    };
    expect(storyGaps({ ...ready, challenge })).toEqual([]);
    expect(
      storyGaps({
        ...ready,
        challenge: {
          ...challenge,
          arabicQuestion: "",
          choices: [challenge.choices[0]!, { text: "She kept it", arabicText: "" }],
          answer: null,
        },
        outcomes: [{ text: "Be kind", competency: null }],
      }),
    ).toEqual([
      "challengeArabicQuestion",
      "challengeArabicChoices",
      "challengeAnswer",
      "outcomeCompetencies",
    ]);
  });
});
