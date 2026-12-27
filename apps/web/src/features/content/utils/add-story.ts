import { apiRequest, type ApiResult } from "@/shared/api/client";
import { AGE_BANDS, type AgeBand, LEVELS, type Level } from "./content-list";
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

const emptyChoice = (): StoryChoice => ({ text: "", arabicText: "" });
export const emptyOutcome = (): StoryOutcome => ({ text: "", arabicText: "", competencies: [] });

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

const blank = (text: string) => text.trim() === "";
const text = (value: string) => (blank(value) ? null : value.trim());
/** The choices with English text: the ones the package keeps. */
const keptChoices = (challenge: StoryChallenge) =>
  challenge.choices.filter((choice) => !blank(choice.text));
const anyText = (...texts: string[]) => texts.some((item) => !blank(item));
const missionBegun = (mission: StoryMission) =>
  anyText(mission.title, mission.arabicTitle, mission.does, mission.arabicDoes);

/** The second task is asked for only under the story's own. */
const hasSecondTask = ({ mission, second }: StoryForm) => mission.on && second.on;
/** The outcomes that are written; none without the task they are read under. */
const writtenOutcomes = ({ mission, outcomes }: StoryForm) =>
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

/**
 * Everything the story still needs before review: both titles, whom it is for, its video, the challenge (if it is on)
 * in both languages with its answer, and the task (if it is on) in full, with its second task (if that is
 * on) and outcomes in both languages that each have a competency.
 */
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

/** The chosen age bands as the API takes them, the youngest first. With none, it keeps what it had. */
const agesBody = (chosen: readonly AgeBand[]) => {
  const ages = AGE_BANDS.filter((age) => chosen.includes(age));
  return { ageBand: ages[0] ?? AGE_BANDS[0], ...(ages.length > 0 ? { ageBands: ages } : {}) };
};

/** The story itself. */
export const storyBody = (form: StoryForm) => ({
  title: form.title.trim(),
  type: "story",
  ...agesBody(form.ages),
  ...(form.levels.length > 0
    ? { levels: LEVELS.filter((level) => form.levels.includes(level)) }
    : {}),
  language: "en",
  domain: STORY_DOMAIN,
  pillars: [STORY_DOMAIN],
  // The Content editor (119-4329) shows the question and the outcomes on the story itself
  challenge:
    form.challenge.on && !blank(form.challenge.question)
      ? { question: form.challenge.question.trim() }
      : null,
  outcomes: writtenOutcomes(form).map((outcome) => outcome.text.trim()),
  arabic: {
    title: text(form.arabicTitle),
    challengeQuestion: form.challenge.on ? text(form.challenge.arabicQuestion) : null,
    // In the order of `outcomes`
    outcomes: writtenOutcomes(form).map((outcome) => outcome.arabicText.trim()),
  },
});

/** The story mission: given out when the child finishes the story, so it has no day of its own. */
export const storyMissionBody = (mission: StoryMission, ages: readonly AgeBand[]) => ({
  title: mission.title.trim(),
  type: "task",
  ...agesBody(ages),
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
    ...storyMissionBody(second, second.ages),
    domain: planet,
    pillars: [planet, ...second.competencies.filter((item) => item !== planet)],
    taskDate: second.date,
  };
}

export type StoryIds = { story: string | null; mission: string | null; second: string | null };
export const NO_STORY_IDS: StoryIds = { story: null, mission: null, second: null };

/** Saves the story as a draft: the story, the missions that have a title, and their package. */
export async function saveStory(
  token: string,
  form: StoryForm,
  ids: StoryIds,
): Promise<ApiResult<{ ids: StoryIds; savedAt: string }>> {
  const story = await saveContent(token, storyBody(form), ids.story);
  if (!story.ok) return story;
  const saved = await saveStoryMissions(
    token,
    form,
    { ...ids, story: story.data.id },
    packageOf(form),
  );
  if (!saved.ok) return saved;
  return { ok: true, data: { ids: saved.data, savedAt: story.data.savedAt } };
}

/** What the story package holds besides its missions (docs/contracts/story-package.md). */
export type PackageRest = {
  outcomes: string[];
  outcomeCompetencies?: Competency[][];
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
  const outcomes = writtenOutcomes(form);
  const { challenge } = form;
  const kept = keptChoices(challenge);
  const chosen = challenge.answer === null ? undefined : challenge.choices[challenge.answer];
  const answer = chosen ? kept.indexOf(chosen) : -1;
  return {
    outcomes: outcomes.map((outcome) => outcome.text.trim()),
    outcomeCompetencies: outcomes.map((outcome) => outcome.competencies),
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
  fallback: {
    question: string;
    arabicQuestion: string;
    outcomes: string[];
    arabicOutcomes: string[];
  },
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
          // The story keeps the Arabic, beside the same sentence
          arabicText: fallback.arabicOutcomes[fallback.outcomes.indexOf(outcome)] ?? "",
          competencies: pkg?.outcomeCompetencies?.[at] ?? [],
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
 * Saves the missions of a saved story and the package that links them, and gives their ids. A mission
 * with no title yet is not saved: the package waits for it with the challenge and the outcomes. One
 * turned off after it was saved is archived. The package is saved whole, so the rest
 * of it is sent back as it is.
 */
export async function saveStoryMissions(
  token: string,
  form: StoryForm,
  ids: StoryIds,
  rest: PackageRest,
): Promise<ApiResult<StoryIds>> {
  const next: StoryIds = { ...ids };
  /** Takes a saved mission that was turned off away. */
  const archive = (id: string) =>
    apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(id)}`, { token, method: "DELETE" });

  if (form.mission.on && !blank(form.mission.title)) {
    const [level] = form.levels;
    const mission = await saveContent(
      token,
      // The children who finish the story get its task. A task has one level, or every one of them.
      {
        ...storyMissionBody(form.mission, form.ages),
        level: form.levels.length === 1 && level ? level : null,
      },
      ids.mission,
    );
    if (!mission.ok) return mission;
    next.mission = mission.data.id;
  } else if (ids.mission && !form.mission.on) {
    const archived = await archive(ids.mission);
    if (!archived.ok) return archived;
    next.mission = null;
  }

  const second = hasSecondTask(form);
  if (second && !blank(form.second.title) && form.second.planet) {
    const saved = await saveContent(token, secondMissionBody(form.second), ids.second);
    if (!saved.ok) return saved;
    next.second = saved.data.id;
  } else if (ids.second && !second) {
    const archived = await archive(ids.second);
    if (!archived.ok) return archived;
    next.second = null;
  }

  const linked = await apiRequest<unknown>(
    `/api/v1/stories/${encodeURIComponent(next.story ?? "")}/task`,
    { token, method: "PUT", body: { ...rest, taskId: next.mission, secondTaskId: next.second } },
  );
  if (!linked.ok) return linked;
  return { ok: true, data: next };
}
