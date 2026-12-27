import { AGE_BANDS, type AgeBand, LEVELS } from "./content-list";
import type { Competency } from "./add-content";
import {
  type StoryMission,
  type SecondMission,
  type StoryForm,
  blank,
  text,
  keptChoices,
  writtenOutcomes,
} from "./add-story";

/** Every story is on the Story planet, which opens the Future skills stories. */
const STORY_DOMAIN = "future_skills";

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
