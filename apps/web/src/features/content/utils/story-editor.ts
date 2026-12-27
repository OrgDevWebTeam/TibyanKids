import { apiRequest, type ApiResult } from "@/shared/api/client";
import { COMPETENCIES, type Competency, saveContent } from "./add-content";
import { type SavedVideo } from "./add-planet";
import { EMPTY_STORY, type StoryForm } from "./add-story";
import { type PackageRest, type StoryIds, storyBody } from "./story-body";
import { saveStoryMissions } from "./story-saving";
import { type AgeBand, type Level, bandsOf, levelsOf } from "./content-list";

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
export type EditorForm = Omit<StoryForm, "outcomes"> & {
  question: string;
  arabicQuestion: string;
  /** Kept in order; an outcome being written may be empty until it is saved. */
  outcomes: string[];
  /** The saved outcomes and their Arabic, which this form does not show: kept while one is unchanged. */
  saved: { outcomes: string[]; arabic: string[] };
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
  ageBands?: AgeBand[];
  level?: Level;
  levels?: Level[];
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
    outcomes?: string[];
  } | null;
  video?: SavedVideo | null;
  updatedAt: string;
  updatedBy?: { name: string } | null;
};

type ApiPackage = PackageRest & {
  taskId: string | null;
  secondTaskId: string | null;
  challenge: {
    prompt: string | null;
    arabicPrompt?: string | null;
    options: { text: string; arabicText?: string | null }[];
    answer?: number | null;
  };
};

/** Whether it is one of the skills. */
const isCompetency = (value: string): value is Competency =>
  (COMPETENCIES as readonly string[]).includes(value);

/** Reads one content item. */
const getContent = (token: string, id: string) =>
  apiRequest<{ content: ApiContent }>(`/api/v1/content/${encodeURIComponent(id)}`, { token });

/** A saved mission as the form holds it. */
function missionOf(content: ApiContent | null | undefined) {
  return {
    title: content?.title ?? "",
    arabicTitle: content?.arabic?.title ?? "",
    does: content?.taskText ?? "",
    arabicDoes: content?.arabic?.taskText ?? "",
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
  const form: EditorForm = {
    ...EMPTY_STORY,
    title: story.title,
    arabicTitle: story.arabic?.title ?? "",
    // The outcomes are read under the task, so a draft that has some was going to have one
    mission: { ...missionOf(mission), on: Boolean(mission) || Boolean(story.outcomes?.length) },
    second: {
      ...missionOf(second),
      on: Boolean(second),
      ages: second ? bandsOf(second) : bandsOf(story),
      planet: secondPlanet,
      date: second?.taskDate?.slice(0, 10) ?? null,
    },
    question: story.challenge?.question ?? "",
    arabicQuestion: story.arabic?.challengeQuestion ?? "",
    outcomes: story.outcomes ?? [],
    saved: { outcomes: story.outcomes ?? [], arabic: story.arabic?.outcomes ?? [] },
    ages: bandsOf(story),
    levels: levelsOf(story),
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

/** What stops the draft: the English titles, and a planet for a second task that has a title. */
export const EDITOR_MISSING = ["title", "missionTitle", "secondPlanet"] as const;
export type EditorMissing = (typeof EDITOR_MISSING)[number];

/** Whether nothing is written. */
const blank = (text: string) => text.trim() === "";
/** The text without spaces around it; nothing when empty. */
const text = (value: string) => (blank(value) ? null : value.trim());

/** The story's task is optional: it is there once something of it is written. */
export const hasTask = (form: EditorForm) =>
  hasSecond(form) ||
  [form.mission.title, form.mission.arabicTitle, form.mission.does, form.mission.arabicDoes].some(
    (item) => !blank(item),
  );

/** The second mission is there once it has a title: Ola's editor has no switch for it. */
export const hasSecond = (form: EditorForm) =>
  !blank(form.second.title) || !blank(form.second.arabicTitle);

/** What is still missing. */
export function editorProblems(form: EditorForm): EditorMissing[] {
  const missing: Record<EditorMissing, boolean> = {
    title: blank(form.title),
    missionTitle: hasTask(form) && blank(form.mission.title),
    secondPlanet: hasSecond(form) && form.second.planet === null,
  };
  return EDITOR_MISSING.filter((key) => missing[key]);
}

/** The story with the editor's own parts: the challenge question, the outcomes and the Tags. */
export function editorStoryBody(form: EditorForm) {
  const question = text(form.question);
  const outcomes = form.outcomes.map((outcome) => outcome.trim()).filter(Boolean);
  return {
    ...storyBody({ ...form, outcomes: [] }),
    challenge: question ? { question } : null,
    outcomes,
    arabic: {
      title: text(form.arabicTitle),
      challengeQuestion: text(form.arabicQuestion),
      outcomes: outcomes.map(
        (outcome) => form.saved.arabic[form.saved.outcomes.indexOf(outcome)] ?? "",
      ),
    },
  };
}

/** Saves the story, then its missions and their package. */
export async function saveEditor(
  token: string,
  form: EditorForm,
  ids: StoryIds,
  rest: PackageRest,
): Promise<ApiResult<{ ids: StoryIds; savedAt: string }>> {
  // A mission with nothing written any more is archived
  const story = await saveContent(token, editorStoryBody(form), ids.story);
  if (!story.ok) return story;
  const linked: StoryForm = {
    ...form,
    outcomes: [],
    mission: { ...form.mission, on: hasTask(form) },
    second: { ...form.second, ages: form.ages, on: hasSecond(form) },
  };
  const saved = await saveStoryMissions(token, linked, { ...ids, story: story.data.id }, rest);
  if (!saved.ok) return saved;
  return { ok: true, data: { ids: saved.data, savedAt: story.data.savedAt } };
}

/** The bin on the video row: the video leaves this draft. */
export function removeVideo(token: string, id: string) {
  return apiRequest<unknown>(`/api/v1/content/${encodeURIComponent(id)}/video`, {
    token,
    method: "DELETE",
  });
}
