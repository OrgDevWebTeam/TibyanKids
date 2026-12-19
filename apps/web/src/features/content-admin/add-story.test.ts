import { describe, expect, it } from "vitest";
import {
  EMPTY_STORY,
  gapSteps,
  nextStep,
  previousStep,
  type StoryForm,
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
});

describe("the bodies", () => {
  it("puts the story on the Story planet, in its mission's age band", () => {
    expect(storyBody(story)).toEqual({
      title: "Asia & Sham: The lost lantern",
      type: "story",
      ageBand: "9-11",
      language: "en",
      domain: "future_skills",
      pillars: ["future_skills"],
      arabic: { title: "آسيا وشام: الفانوس الضائع" },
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

  it("goes through the built steps in order", () => {
    expect(nextStep("story")).toBe("mission");
    expect(nextStep("mission")).toBe("preview");
    expect(nextStep("preview")).toBeNull();
    expect(previousStep("preview")).toBe("mission");
    expect(previousStep("story")).toBeNull();
  });

  it("lists what the story needs before review, and the steps that fill it in", () => {
    const gaps = storyGaps({
      ...story,
      arabicTitle: "أسيا والفانوس",
      mission: { ...story.mission, arabicTitle: "أعد شيئًا" },
      second: { ...story.mission, on: true, planet: "character", date: null },
    });
    expect(gaps).toEqual(["secondDate"]);
    expect(gapSteps(gaps)).toEqual(["mission"]);
    expect(gapSteps(storyGaps(EMPTY_STORY))).toEqual(["story", "mission"]);
  });
});
