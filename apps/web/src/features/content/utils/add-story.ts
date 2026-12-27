import type { AgeBand, Level } from "./content-list";
import type { Competency } from "./add-content";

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

/** The step before this one. */
export const previousStep = (step: StoryStep): StoryStep | null =>
  STORY_STEPS[STORY_STEPS.indexOf(step) - 1] ?? null;

export type StoryMission = {
  title: string;
  arabicTitle: string;
  does: string;
  arabicDoes: string;
  competencies: Competency[];
};

/** Step 3 · Task: optional. Turned on, it is complete before review, and so are its outcomes. */
export type StoryTask = StoryMission & { on: boolean };

export type SecondMission = StoryTask & {
  ages: AgeBand[];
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

/**
 * Step 4 · Outcomes: what the parents should know about the story, one sentence each, and what it
 * counts toward, one competency or several. They read it under the story's task, so a story with no
 * task has none.
 */
export type StoryOutcome = { text: string; arabicText: string; competencies: Competency[] };

/** Ola's "Up to 3 choices", and the 10 outcomes the API allows. */
export const MAX_CHOICES = 3;

export const MAX_OUTCOMES = 10;

export type StoryForm = {
  title: string;
  arabicTitle: string;
  /** Only children of these age bands, at these levels, get the story and its task. */
  ages: AgeBand[];
  levels: Level[];
  challenge: StoryChallenge;
  mission: StoryTask;
  second: SecondMission;
  outcomes: StoryOutcome[];
  /** The package's word list, which no step shows: kept as it is. */
  vocabulary: { word: string; meaning: string }[];
};

/** A choice with nothing written. */
export const emptyChoice = (): StoryChoice => ({ text: "", arabicText: "" });

/** An ending with nothing written. */
export const emptyOutcome = (): StoryOutcome => ({ text: "", arabicText: "", competencies: [] });

/** A task with nothing written. */
const emptyMission = (): StoryMission => ({
  title: "",
  arabicTitle: "",
  does: "",
  arabicDoes: "",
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
  ages: ["6-8"],
  levels: ["beginner"],
  challenge: EMPTY_CHALLENGE,
  mission: { ...emptyMission(), on: false },
  second: { ...emptyMission(), on: false, ages: ["6-8"], planet: null, date: null },
  outcomes: [emptyOutcome()],
  vocabulary: [],
};

/**
 * What a draft cannot be kept with: no title, no age band or no level, and a challenge or a task that
 * was begun without what the API needs of it. It never stops the author from moving between the steps.
 */
export const STORY_MISSING = [
  "title",
  "ages",
  "levels",
  "challengeQuestion",
  "challengeChoices",
  "missionTitle",
  "secondTitle",
  "secondAges",
  "secondPlanet",
] as const;

export type StoryMissing = (typeof STORY_MISSING)[number];

/** Whether nothing is written. */
export const blank = (text: string) => text.trim() === "";
/** The text without spaces around it; nothing when empty. */
export const text = (value: string) => (blank(value) ? null : value.trim());
/** The choices with English text: the ones the package keeps. */
export const keptChoices = (challenge: StoryChallenge) =>
  challenge.choices.filter((choice) => !blank(choice.text));

/** Whether something is written in one of them. */
const anyText = (...texts: string[]) => texts.some((item) => !blank(item));

/** Whether the task was started. */
const missionBegun = (mission: StoryMission) =>
  anyText(mission.title, mission.arabicTitle, mission.does, mission.arabicDoes);

/** The second task is asked for only under the story's own. */
export const hasSecondTask = ({ mission, second }: StoryForm) => mission.on && second.on;
/** The outcomes that are written; none without the task they are read under. */
export const writtenOutcomes = ({ mission, outcomes }: StoryForm) =>
  mission.on ? outcomes.filter((outcome) => !blank(outcome.text)) : [];

/** What was begun and would be lost if the draft were kept now. */
export function storyDraftProblems(form: StoryForm): StoryMissing[] {
  const { challenge, mission, second } = form;
  const asked =
    challenge.on &&
    anyText(
      challenge.question,
      challenge.arabicQuestion,
      ...challenge.choices.flatMap((choice) => [choice.text, choice.arabicText]),
    );
  const again =
    hasSecondTask(form) && (missionBegun(second) || Boolean(second.planet ?? second.date));
  const missing: Record<StoryMissing, boolean> = {
    title: blank(form.title),
    ages: form.ages.length === 0,
    levels: form.levels.length === 0,
    challengeQuestion: asked && blank(challenge.question),
    challengeChoices: asked && keptChoices(challenge).length < 2,
    missionTitle: mission.on && missionBegun(mission) && blank(mission.title),
    secondTitle: again && blank(second.title),
    secondAges: again && second.ages.length === 0,
    secondPlanet: again && second.planet === null,
  };
  return STORY_MISSING.filter((key) => missing[key]);
}

/** What stops a story going to review (Ola's Preview, 233-244015), in the steps' order. */
export const STORY_GAPS = [
  "title",
  "arabicTitle",
  "ages",
  "levels",
  "video",
  "videoReady",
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
  "secondAges",
  "secondPlanet",
  "secondDate",
  "outcomes",
  "outcomesArabic",
  "outcomeCompetencies",
] as const;

export type StoryGap = (typeof STORY_GAPS)[number];

/** The step where each gap is filled in. */
export const GAP_STEP: Record<StoryGap, StoryStep> = {
  title: "story",
  arabicTitle: "story",
  ages: "story",
  levels: "story",
  video: "story",
  videoReady: "story",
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
  secondAges: "mission",
  secondPlanet: "mission",
  secondDate: "mission",
  outcomes: "outcomes",
  outcomesArabic: "outcomes",
  outcomeCompetencies: "outcomes",
};

/** How the story's video is: it must be there, and ready to play. */
export type StoryVideo = "none" | "preparing" | "ready";

/** What the story still needs before its review. */
export function storyGaps(form: StoryForm, video: StoryVideo): StoryGap[] {
  const task = form.mission.on;
  const second = hasSecondTask(form);
  const challenge = form.challenge;
  const choices = keptChoices(challenge);
  const outcomes = writtenOutcomes(form);
  const missing: Record<StoryGap, boolean> = {
    title: blank(form.title),
    arabicTitle: blank(form.arabicTitle),
    ages: form.ages.length === 0,
    levels: form.levels.length === 0,
    video: video === "none",
    videoReady: video === "preparing",
    challengeQuestion: challenge.on && blank(challenge.question),
    challengeArabicQuestion: challenge.on && blank(challenge.arabicQuestion),
    challengeChoices: challenge.on && choices.length < 2,
    challengeArabicChoices: challenge.on && choices.some((choice) => blank(choice.arabicText)),
    challengeAnswer:
      challenge.on &&
      (challenge.answer === null || blank(challenge.choices[challenge.answer]?.text ?? "")),
    missionTitle: task && blank(form.mission.title),
    missionArabicTitle: task && blank(form.mission.arabicTitle),
    // A mission is read aloud in both languages (the API's mission rules)
    missionDoes: task && blank(form.mission.does),
    missionArabicDoes: task && blank(form.mission.arabicDoes),
    secondTitle: second && blank(form.second.title),
    secondArabicTitle: second && blank(form.second.arabicTitle),
    secondDoes: second && blank(form.second.does),
    secondArabicDoes: second && blank(form.second.arabicDoes),
    secondAges: second && form.second.ages.length === 0,
    secondPlanet: second && form.second.planet === null,
    secondDate: second && form.second.date === null,
    outcomes: task && outcomes.length === 0,
    outcomesArabic: outcomes.some((outcome) => blank(outcome.arabicText)),
    outcomeCompetencies: outcomes.some((outcome) => outcome.competencies.length === 0),
  };
  return STORY_GAPS.filter((key) => missing[key]);
}

/** The steps with something missing, each once, in the steps' order. */
export const gapSteps = (gaps: readonly StoryGap[]): StoryStep[] =>
  STORY_STEPS.filter((step) => gaps.some((gap) => GAP_STEP[gap] === step));
