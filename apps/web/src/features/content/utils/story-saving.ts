import { apiRequest, type ApiResult } from "@/shared/api/client";
import { saveContent } from "./add-content";
import {
  type StoryForm,
  emptyChoice,
  emptyOutcome,
  EMPTY_CHALLENGE,
  blank,
  hasSecondTask,
} from "./add-story";
import {
  storyBody,
  storyMissionBody,
  secondMissionBody,
  type StoryIds,
  type PackageRest,
  packageOf,
} from "./story-body";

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
