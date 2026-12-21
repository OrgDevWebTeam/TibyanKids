import { apiRequest, type ApiResult } from "@/lib/api/client";
import { type AgeBand, type Level } from "./content-list";
import { type Competency, saveContent } from "./add-content";

// A story with a mission after it, built in five steps: Add content · Story (tibyan v2, "content
// admin", 576-235676 and 576-235879) and Building a Story (233-243391): Story, Challenge, Mission,
// Outcomes and Preview, then "Send to review" (docs/contracts/content-add.md, "Stories", and
// docs/contracts/story-package.md).

/** The five steps, in the design's order. */
export const STORY_STEPS = ["story", "challenge", "mission", "outcomes", "preview"] as const;
export type StoryStep = (typeof STORY_STEPS)[number];
/** The step after this one, and the one before it. */
export const nextStep = (step: StoryStep): StoryStep | null =>
  STORY_STEPS[STORY_STEPS.indexOf(step) + 1] ?? null;
export const previousStep = (step: StoryStep): StoryStep | null =>
  STORY_STEPS[STORY_STEPS.indexOf(step) - 1] ?? null;

/** Every story is on the Story planet, which opens the Future skills stories. */
const STORY_DOMAIN = "future_skills";

export type StoryMission = {
  title: string;
  arabicTitle: string;
  does: string;
  arabicDoes: string;
  age: AgeBand;
  competencies: Competency[];
};

export type SecondMission = StoryMission & {
  on: boolean;
  planet: Competency | null;
  /** YYYY-MM-DD */
  date: string | null;
};

/** One choice of the challenge, in both languages (step 2). */
export type StoryChoice = { text: string; arabicText: string };

/** Step 2 · Challenge: optional, one question in both languages, two or three choices. */
export type StoryChallenge = {
  on: boolean;
  question: string;
  arabicQuestion: string;
  choices: StoryChoice[];
  /** The place of the correct choice, the same in both languages. */
  answer: number | null;
};

/** Step 4 · Outcomes: one sentence each, and what it counts toward. */
export type StoryOutcome = { text: string; competency: Competency | null };

/** Ola's "Up to 3 choices", and the 10 outcomes the API allows. */
export const MAX_CHOICES = 3;
export const MAX_OUTCOMES = 10;

export type StoryForm = {
  title: string;
  arabicTitle: string;
  /** Only children at this level get it. */
  level: Level;
  challenge: StoryChallenge;
  mission: StoryMission;
  second: SecondMission;
  outcomes: StoryOutcome[];
  /** The package's word list, which no step shows: kept as it is. */
  vocabulary: { word: string; meaning: string }[];
};

const emptyChoice = (): StoryChoice => ({ text: "", arabicText: "" });
export const emptyOutcome = (): StoryOutcome => ({ text: "", competency: null });

const emptyMission = (): StoryMission => ({
  title: "",
  arabicTitle: "",
  does: "",
  arabicDoes: "",
  age: "6-8",
  competencies: [],
});

export const EMPTY_CHALLENGE: StoryChallenge = {
  on: false,
  question: "",
  arabicQuestion: "",
  choices: [emptyChoice(), emptyChoice()],
  answer: null,
};

export const EMPTY_STORY: StoryForm = {
  title: "",
  arabicTitle: "",
  level: "beginner",
  challenge: EMPTY_CHALLENGE,
  mission: emptyMission(),
  second: { ...emptyMission(), on: false, planet: null, date: null },
  outcomes: [emptyOutcome()],
  vocabulary: [],
};

/**
 * What a draft cannot be kept without: the English titles, the second mission's planet, and a
 * challenge that is on needs its English question and two English choices (the API's own rule).
 */
export const STORY_MISSING = [
  "title",
  "challengeQuestion",
  "challengeChoices",
  "missionTitle",
  "secondTitle",
  "secondPlanet",
] as const;
export type StoryMissing = (typeof STORY_MISSING)[number];

const blank = (text: string) => text.trim() === "";
const text = (value: string) => (blank(value) ? null : value.trim());
/** The choices with English text: the ones the package keeps. */
const keptChoices = (challenge: StoryChallenge) =>
  challenge.choices.filter((choice) => !blank(choice.text));

/**
 * What stops the draft at this step. The story always needs its English title; the missions only
 * once their step is reached and something was written in them.
 */
export function storyDraftProblems(form: StoryForm, step: StoryStep): StoryMissing[] {
  const atMission = step === "mission";
  const challenge = step === "challenge" && form.challenge.on;
  const missing: Record<StoryMissing, boolean> = {
    title: blank(form.title),
    challengeQuestion: challenge && blank(form.challenge.question),
    challengeChoices: challenge && keptChoices(form.challenge).length < 2,
    missionTitle: atMission && blank(form.mission.title),
    secondTitle: atMission && form.second.on && blank(form.second.title),
    secondPlanet: atMission && form.second.on && form.second.planet === null,
  };
  return STORY_MISSING.filter((key) => missing[key]);
}

/** What stops a story going to review (Ola's Preview, 233-244015), in the steps' order. */
export const STORY_GAPS = [
  "title",
  "arabicTitle",
  "challengeQuestion",
  "challengeArabicQuestion",
  "challengeChoices",
  "challengeArabicChoices",
  "challengeAnswer",
  "missionTitle",
  "missionArabicTitle",
  "missionDoes",
  "missionArabicDoes",
  "secondTitle",
  "secondArabicTitle",
  "secondDoes",
  "secondArabicDoes",
  "secondPlanet",
  "secondDate",
  "outcomes",
  "outcomeCompetencies",
] as const;
export type StoryGap = (typeof STORY_GAPS)[number];

/** The step where each gap is filled in. */
export const GAP_STEP: Record<StoryGap, StoryStep> = {
  title: "story",
  arabicTitle: "story",
  challengeQuestion: "challenge",
  challengeArabicQuestion: "challenge",
  challengeChoices: "challenge",
  challengeArabicChoices: "challenge",
  challengeAnswer: "challenge",
  missionTitle: "mission",
  missionArabicTitle: "mission",
  missionDoes: "mission",
  missionArabicDoes: "mission",
  secondTitle: "mission",
  secondArabicTitle: "mission",
  secondDoes: "mission",
  secondArabicDoes: "mission",
  secondPlanet: "mission",
  secondDate: "mission",
  outcomes: "outcomes",
  outcomeCompetencies: "outcomes",
};

/**
 * Everything the story still needs before review: both titles, the challenge (if it is on) in both
 * languages with its answer, both missions in full, and outcomes that each have a competency.
 */
export function storyGaps(form: StoryForm): StoryGap[] {
  const second = form.second.on;
  const challenge = form.challenge;
  const choices = keptChoices(challenge);
  const outcomes = form.outcomes.filter((outcome) => !blank(outcome.text));
  const missing: Record<StoryGap, boolean> = {
    title: blank(form.title),
    arabicTitle: blank(form.arabicTitle),
    challengeQuestion: challenge.on && blank(challenge.question),
    challengeArabicQuestion: challenge.on && blank(challenge.arabicQuestion),
    challengeChoices: challenge.on && choices.length < 2,
    challengeArabicChoices: challenge.on && choices.some((choice) => blank(choice.arabicText)),
    challengeAnswer:
      challenge.on &&
      (challenge.answer === null || blank(challenge.choices[challenge.answer]?.text ?? "")),
    missionTitle: blank(form.mission.title),
    missionArabicTitle: blank(form.mission.arabicTitle),
    // A mission is read aloud in both languages (the API's mission rules)
    missionDoes: blank(form.mission.does),
    missionArabicDoes: blank(form.mission.arabicDoes),
    secondTitle: second && blank(form.second.title),
    secondArabicTitle: second && blank(form.second.arabicTitle),
    secondDoes: second && blank(form.second.does),
    secondArabicDoes: second && blank(form.second.arabicDoes),
    secondPlanet: second && form.second.planet === null,
    secondDate: second && form.second.date === null,
    outcomes: outcomes.length === 0,
    outcomeCompetencies: outcomes.some((outcome) => outcome.competency === null),
  };
  return STORY_GAPS.filter((key) => missing[key]);
}

/** The steps with something missing, each once, in the steps' order. */
export const gapSteps = (gaps: readonly StoryGap[]): StoryStep[] =>
  STORY_STEPS.filter((step) => gaps.some((gap) => GAP_STEP[gap] === step));

/** The story itself. Its age band follows the story mission's, so the two always match. */
export const storyBody = (form: StoryForm) => ({
  title: form.title.trim(),
  type: "story",
  ageBand: form.mission.age,
  level: form.level,
  language: "en",
  domain: STORY_DOMAIN,
  pillars: [STORY_DOMAIN],
  // The Content editor (119-4329) shows the question and the outcomes on the story itself
  challenge:
    form.challenge.on && !blank(form.challenge.question)
      ? { question: form.challenge.question.trim() }
      : null,
  outcomes: form.outcomes.map((outcome) => outcome.text.trim()).filter(Boolean),
  arabic: {
    title: text(form.arabicTitle),
    challengeQuestion: form.challenge.on ? text(form.challenge.arabicQuestion) : null,
  },
});

/** The story mission: given out when the child finishes the story, so it has no day of its own. */
export const storyMissionBody = (mission: StoryMission) => ({
  title: mission.title.trim(),
  type: "task",
  ageBand: mission.age,
  language: "en",
  domain: STORY_DOMAIN,
  pillars: [STORY_DOMAIN, ...mission.competencies],
  taskText: text(mission.does),
  arabic: { title: text(mission.arabicTitle), taskText: text(mission.arabicDoes) },
  daily: false,
  taskDate: null,
});

/** The second mission: on the planet and the day the author chose, like any dated mission. */
export function secondMissionBody(second: SecondMission) {
  const planet = second.planet ?? "character";
  return {
    ...storyMissionBody(second),
    domain: planet,
    pillars: [planet, ...second.competencies.filter((item) => item !== planet)],
    taskDate: second.date,
  };
}

export type StoryIds = { story: string | null; mission: string | null; second: string | null };
export const NO_STORY_IDS: StoryIds = { story: null, mission: null, second: null };

/**
 * Saves the story as a draft. From the Mission step on (once it has a mission) also its missions
 * and the package that links them, with the challenge and the outcomes. A second mission turned off
 * after it was saved is archived.
 */
export async function saveStory(
  token: string,
  form: StoryForm,
  step: StoryStep,
  ids: StoryIds,
): Promise<ApiResult<{ ids: StoryIds; savedAt: string }>> {
  const story = await saveContent(token, storyBody(form), ids.story);
  if (!story.ok) return story;
  const next: StoryIds = { ...ids, story: story.data.id };
  if (step !== "mission" && !ids.mission) {
    return { ok: true, data: { ids: next, savedAt: story.data.savedAt } };
  }
  return saveStoryMissions(token, form, next, packageOf(form));
}

/** What the story package holds besides its missions (docs/contracts/story-package.md). */
export type PackageRest = {
  outcomes: string[];
  outcomeCompetencies?: (Competency | null)[];
  vocabulary: { word: string; meaning: string }[];
  challenge?: {
    prompt: string;
    arabicPrompt?: string | null;
    options: { text: string; arabicText?: string | null }[];
    answer?: number | null;
  };
};

/** The package's challenge and outcomes from steps 2 and 4. Blank outcomes and choices are left out. */
export function packageOf(form: StoryForm): PackageRest {
  const outcomes = form.outcomes.filter((outcome) => !blank(outcome.text));
  const { challenge } = form;
  const kept = keptChoices(challenge);
  const chosen = challenge.answer === null ? undefined : challenge.choices[challenge.answer];
  const answer = chosen ? kept.indexOf(chosen) : -1;
  return {
    outcomes: outcomes.map((outcome) => outcome.text.trim()),
    outcomeCompetencies: outcomes.map((outcome) => outcome.competency),
    vocabulary: form.vocabulary,
    ...(challenge.on && !blank(challenge.question) && kept.length >= 2
      ? {
          challenge: {
            prompt: challenge.question.trim(),
            arabicPrompt: text(challenge.arabicQuestion),
            options: kept.map((choice) => ({
              text: choice.text.trim(),
              arabicText: text(choice.arabicText),
            })),
            answer: answer >= 0 ? answer : null,
          },
        }
      : {}),
  };
}

/** A saved package's challenge and outcomes as steps 2 and 4 show them. */
export function stepsOf(
  pkg: PackageRest | null,
  fallback: { question: string; arabicQuestion: string; outcomes: string[] },
): Pick<StoryForm, "challenge" | "outcomes" | "vocabulary"> {
  const saved = pkg?.challenge;
  const choices = (saved?.options ?? []).map((option) => ({
    text: option.text,
    arabicText: option.arabicText ?? "",
  }));
  while (choices.length < 2) choices.push(emptyChoice());
  const texts = pkg?.outcomes.length ? pkg.outcomes : fallback.outcomes;
  return {
    challenge: saved
      ? {
          on: true,
          question: saved.prompt,
          arabicQuestion: saved.arabicPrompt ?? "",
          choices,
          answer: saved.answer ?? null,
        }
      : {
          ...EMPTY_CHALLENGE,
          on: !blank(fallback.question),
          question: fallback.question,
          arabicQuestion: fallback.arabicQuestion,
        },
    outcomes: texts.length
      ? texts.map((outcome, at) => ({
          text: outcome,
          competency: pkg?.outcomeCompetencies?.[at] ?? null,
        }))
      : [emptyOutcome()],
    vocabulary: pkg?.vocabulary ?? [],
  };
}

/** Building a Story's "Send to review": the story with its missions (story-package.md). */
export const sendStory = (token: string, id: string) =>
  apiRequest<{ story: { id: string; status: string; submittedAt: string } }>(
    `/api/v1/stories/${encodeURIComponent(id)}/submit-review`,
    { token, method: "PATCH" },
  );
/**
 * Saves the missions of a saved story and the package that links them. A second mission turned off
 * after it was saved is archived. The package is saved whole, so the rest of it is sent back as it is.
 */
export async function saveStoryMissions(
  token: string,
  form: StoryForm,
  ids: StoryIds,
  rest: PackageRest,
): Promise<ApiResult<{ ids: StoryIds; savedAt: string }>> {
  const next: StoryIds = { ...ids };
  const mission = await saveContent(
    token,
    // Children of the story's level finish it, so they are the ones who get its task
    { ...storyMissionBody(form.mission), level: form.level },
    ids.mission,
  );
  if (!mission.ok) return mission;
  next.mission = mission.data.id;

  if (form.second.on) {
    const second = await saveContent(token, secondMissionBody(form.second), ids.second);
    if (!second.ok) return second;
    next.second = second.data.id;
  } else if (ids.second) {
    const archived = await apiRequest<unknown>(
      `/api/v1/content/${encodeURIComponent(ids.second)}`,
      { token, method: "DELETE" },
    );
    if (!archived.ok) return archived;
    next.second = null;
  }

  const linked = await apiRequest<unknown>(
    `/api/v1/stories/${encodeURIComponent(next.story ?? "")}/task`,
    { token, method: "PUT", body: { ...rest, taskId: next.mission, secondTaskId: next.second } },
  );
  if (!linked.ok) return linked;
  return { ok: true, data: { ids: next, savedAt: mission.data.savedAt } };
}
