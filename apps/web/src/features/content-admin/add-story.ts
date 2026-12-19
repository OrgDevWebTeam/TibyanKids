import { apiRequest, type ApiResult } from "@/lib/api/client";
import { type AgeBand } from "./content-list";
import { type Competency, saveContent } from "./add-content";

// A story with a mission after it, built in five steps: Add content · Story (tibyan v2, "content
// admin", 576-235676 and 576-235879) and Building a Story (233-243391). Story, Mission and Preview are
// built. Challenge and Outcomes need fields the API does not have yet, so a story is only kept as a
// draft for now (docs/contracts/content-add.md, "Stories").

/** The five steps, in the design's order. */
export const STORY_STEPS = ["story", "challenge", "mission", "outcomes", "preview"] as const;
export type StoryStep = (typeof STORY_STEPS)[number];
/** The steps that are built. */
export const BUILT_STEPS: readonly StoryStep[] = ["story", "mission", "preview"];

/** The built step after this one, and the one before it. */
export const nextStep = (step: StoryStep): StoryStep | null =>
  BUILT_STEPS[BUILT_STEPS.indexOf(step) + 1] ?? null;
export const previousStep = (step: StoryStep): StoryStep | null =>
  BUILT_STEPS[BUILT_STEPS.indexOf(step) - 1] ?? null;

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

export type StoryForm = {
  title: string;
  arabicTitle: string;
  mission: StoryMission;
  second: SecondMission;
};

const emptyMission = (): StoryMission => ({
  title: "",
  arabicTitle: "",
  does: "",
  arabicDoes: "",
  age: "6-8",
  competencies: [],
});

export const EMPTY_STORY: StoryForm = {
  title: "",
  arabicTitle: "",
  mission: emptyMission(),
  second: { ...emptyMission(), on: false, planet: null, date: null },
};

/** What a draft cannot be kept without: the English titles, and the second mission's planet. */
export const STORY_MISSING = ["title", "missionTitle", "secondTitle", "secondPlanet"] as const;
export type StoryMissing = (typeof STORY_MISSING)[number];

const blank = (text: string) => text.trim() === "";
const text = (value: string) => (blank(value) ? null : value.trim());

/**
 * What stops the draft at this step. The story always needs its English title; the missions only
 * once their step is reached and something was written in them.
 */
export function storyDraftProblems(form: StoryForm, step: StoryStep): StoryMissing[] {
  const atMission = step === "mission";
  const missing: Record<StoryMissing, boolean> = {
    title: blank(form.title),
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
  "missionTitle",
  "missionArabicTitle",
  "secondTitle",
  "secondPlanet",
  "secondDate",
] as const;
export type StoryGap = (typeof STORY_GAPS)[number];

/** The step where each gap is filled in. */
export const GAP_STEP: Record<StoryGap, StoryStep> = {
  title: "story",
  arabicTitle: "story",
  missionTitle: "mission",
  missionArabicTitle: "mission",
  secondTitle: "mission",
  secondPlanet: "mission",
  secondDate: "mission",
};

/** Everything the story still needs before review: both titles, and both missions in full. */
export function storyGaps(form: StoryForm): StoryGap[] {
  const second = form.second.on;
  const missing: Record<StoryGap, boolean> = {
    title: blank(form.title),
    arabicTitle: blank(form.arabicTitle),
    missionTitle: blank(form.mission.title),
    missionArabicTitle: blank(form.mission.arabicTitle),
    secondTitle: second && blank(form.second.title),
    secondPlanet: second && form.second.planet === null,
    secondDate: second && form.second.date === null,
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
  language: "en",
  domain: STORY_DOMAIN,
  pillars: [STORY_DOMAIN],
  arabic: { title: text(form.arabicTitle) },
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
 * Saves the story as a draft, and at the Mission step its missions and the package that links
 * them. A second mission turned off after it was saved is archived.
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
  if (step !== "mission") return { ok: true, data: { ids: next, savedAt: story.data.savedAt } };
  return saveStoryMissions(token, form, next);
}

/** What the story package already holds besides its missions: kept as it is when they are saved. */
export type PackageRest = {
  outcomes: string[];
  vocabulary: { word: string; meaning: string }[];
  challenge?: { prompt: string; options: { text: string }[] };
};
const NOTHING_ELSE: PackageRest = { outcomes: [], vocabulary: [] };

/**
 * Saves the missions of a saved story and the package that links them. A second mission turned off
 * after it was saved is archived. The package is saved whole, so the rest of it is sent back as it is.
 */
export async function saveStoryMissions(
  token: string,
  form: StoryForm,
  ids: StoryIds,
  rest: PackageRest = NOTHING_ELSE,
): Promise<ApiResult<{ ids: StoryIds; savedAt: string }>> {
  const next: StoryIds = { ...ids };
  const mission = await saveContent(token, storyMissionBody(form.mission), ids.mission);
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
