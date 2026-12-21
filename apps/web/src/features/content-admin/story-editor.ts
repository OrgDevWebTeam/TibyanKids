import { apiRequest, type ApiResult } from "@/lib/api/client";
import { COMPETENCIES, type Competency, saveContent } from "./add-content";
import { type SavedVideo } from "./add-planet";
import {
  EMPTY_STORY,
  type PackageRest,
  type StoryForm,
  type StoryIds,
  saveStoryMissions,
  storyBody,
} from "./add-story";
import { AGE_BANDS, type AgeBand, LEVELS, type Level } from "./content-list";

// The Content editor (tibyan v2, "content admin", 119-4329), drawn for a story: its title, video,
// challenge question, story mission, optional second mission and outcomes, with its age band and
// level as Tags. The challenge and the outcomes are the story's own (docs/contracts/content-editor.md);
// the missions are linked by the story package (docs/contracts/content-add.md, "Stories").

/** Only draft and rejected content can be changed: anything else opens read-only. */
export const CHANGEABLE = ["draft", "rejected"] as const;

/** At most 10 outcomes, as the API allows. */
export const MOST_OUTCOMES = 10;

// The editor keeps its outcomes as plain sentences on the story; Building a Story's step 4 gives
// each one a competency in the package (docs/contracts/story-package.md)
export type EditorForm = Omit<StoryForm, "outcomes" | "level"> & {
  question: string;
  arabicQuestion: string;
  /** Kept in order; an outcome being written may be empty until it is saved. */
  outcomes: string[];
  age: AgeBand;
  level: Level | null;
};

export type EditorMeta = {
  status: string;
  /** The statuses of its missions. */
  missions: string[];
  version: number;
  updatedAt: string;
  /** "Huda K.", or null for content from before this was kept. */
  updatedBy: string | null;
  video: SavedVideo | null;
  /** The rest of the package, sent back as it is when the missions are saved. */
  rest: PackageRest;
};

export type LoadedStory = { form: EditorForm; meta: EditorMeta; ids: StoryIds };

type ApiContent = {
  _id: string;
  type: string;
  title: string;
  status: string;
  version?: number;
  ageBand: AgeBand;
  level?: Level;
  domain: string;
  pillars?: string[];
  outcomes?: string[];
  challenge?: { question?: string } | null;
  taskText?: string | null;
  taskDate?: string | null;
  arabic?: {
    title?: string | null;
    taskText?: string | null;
    challengeQuestion?: string | null;
  } | null;
  video?: SavedVideo | null;
  updatedAt: string;
  updatedBy?: { name: string } | null;
};

type ApiPackage = PackageRest & {
  taskId: string;
  secondTaskId: string | null;
  challenge: {
    prompt: string | null;
    arabicPrompt?: string | null;
    options: { text: string; arabicText?: string | null }[];
    answer?: number | null;
  };
};

const isCompetency = (value: string): value is Competency =>
  (COMPETENCIES as readonly string[]).includes(value);

const getContent = (token: string, id: string) =>
  apiRequest<{ content: ApiContent }>(`/api/v1/content/${encodeURIComponent(id)}`, { token });

/** A saved mission as the form holds it. */
function missionOf(content: ApiContent | null | undefined) {
  return {
    title: content?.title ?? "",
    arabicTitle: content?.arabic?.title ?? "",
    does: content?.taskText ?? "",
    arabicDoes: content?.arabic?.taskText ?? "",
    age: content?.ageBand ?? "6-8",
    competencies: (content?.pillars ?? []).filter(isCompetency),
  };
}

/** The story, its package and its missions, as the editor shows them. */
export async function loadStory(token: string, id: string): Promise<ApiResult<LoadedStory>> {
  const found = await getContent(token, id);
  if (!found.ok) return found;
  const story = found.data.content;
  // Only a story has Ola's editor so far
  if (story.type !== "story") return { ok: false, error: { kind: "not-found", status: 404 } };

  // A story saved only at step 1 has no package yet
  const linked = await apiRequest<{ package: ApiPackage }>(
    `/api/v1/stories/${encodeURIComponent(id)}/task`,
    { token },
  );
  const pkg = linked.ok ? linked.data.package : null;
  const [mission, second] = await Promise.all(
    [pkg?.taskId, pkg?.secondTaskId].map(async (taskId) => {
      if (!taskId) return null;
      const result = await getContent(token, taskId);
      return result.ok ? result.data.content : null;
    }),
  );

  const secondPlanet = second?.domain && isCompetency(second.domain) ? second.domain : null;
  const age = AGE_BANDS.includes(story.ageBand) ? story.ageBand : "6-8";
  const form: EditorForm = {
    ...EMPTY_STORY,
    title: story.title,
    arabicTitle: story.arabic?.title ?? "",
    mission: missionOf(mission),
    second: {
      ...missionOf(second),
      on: Boolean(second),
      planet: secondPlanet,
      date: second?.taskDate?.slice(0, 10) ?? null,
    },
    question: story.challenge?.question ?? "",
    arabicQuestion: story.arabic?.challengeQuestion ?? "",
    outcomes: story.outcomes ?? [],
    age,
    level: story.level && LEVELS.includes(story.level) ? story.level : null,
  };
  return {
    ok: true,
    data: {
      form,
      ids: { story: story._id, mission: pkg?.taskId ?? null, second: pkg?.secondTaskId ?? null },
      meta: {
        status: story.status,
        missions: [mission, second].flatMap((item) => (item ? [item.status] : [])),
        version: story.version ?? 1,
        updatedAt: story.updatedAt,
        updatedBy: story.updatedBy?.name ?? null,
        video: story.video ?? null,
        rest: {
          outcomes: pkg?.outcomes ?? [],
          outcomeCompetencies: pkg?.outcomeCompetencies ?? [],
          vocabulary: pkg?.vocabulary ?? [],
          ...(pkg?.challenge.prompt
            ? {
                challenge: {
                  prompt: pkg.challenge.prompt,
                  arabicPrompt: pkg.challenge.arabicPrompt ?? null,
                  options: pkg.challenge.options,
                  answer: pkg.challenge.answer ?? null,
                },
              }
            : {}),
        },
      },
    },
  };
}

/** What stops the draft: the English titles, and a planet for a second mission that has a title. */
export const EDITOR_MISSING = ["title", "missionTitle", "secondPlanet"] as const;
export type EditorMissing = (typeof EDITOR_MISSING)[number];

const blank = (text: string) => text.trim() === "";
const text = (value: string) => (blank(value) ? null : value.trim());

/** The second mission is there once it has a title: Ola's editor has no switch for it. */
export const hasSecond = (form: EditorForm) =>
  !blank(form.second.title) || !blank(form.second.arabicTitle);

export function editorProblems(form: EditorForm): EditorMissing[] {
  const missing: Record<EditorMissing, boolean> = {
    title: blank(form.title),
    missionTitle: blank(form.mission.title),
    secondPlanet: hasSecond(form) && form.second.planet === null,
  };
  return EDITOR_MISSING.filter((key) => missing[key]);
}

/** The story with the editor's own parts: the challenge question, the outcomes and the Tags. */
export function editorStoryBody(form: EditorForm) {
  const question = text(form.question);
  return {
    ...storyBody({
      ...form,
      level: form.level ?? EMPTY_STORY.level,
      outcomes: [],
      mission: { ...form.mission, age: form.age },
    }),
    level: form.level ?? undefined,
    challenge: question ? { question } : null,
    outcomes: form.outcomes.map((outcome) => outcome.trim()).filter(Boolean),
    arabic: { title: text(form.arabicTitle), challengeQuestion: text(form.arabicQuestion) },
  };
}

/**
 * Saves the story, then its missions and their package. Both missions follow the story's age band
 * (the Tags), and a second mission with no title any more is archived.
 */
export async function saveEditor(
  token: string,
  form: EditorForm,
  ids: StoryIds,
  rest: PackageRest,
): Promise<ApiResult<{ ids: StoryIds; savedAt: string }>> {
  const story = await saveContent(token, editorStoryBody(form), ids.story);
  if (!story.ok) return story;
  const linked: StoryForm = {
    ...form,
    level: form.level ?? EMPTY_STORY.level,
    outcomes: [],
    mission: { ...form.mission, age: form.age },
    second: { ...form.second, age: form.age, on: hasSecond(form) },
  };
  return saveStoryMissions(token, linked, { ...ids, story: story.data.id }, rest);
}

/** The bin on the video row: the video leaves this draft. */
export function removeVideo(token: string, id: string) {
  return apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(id)}/video`, {
    token,
    method: "DELETE",
  });
}
