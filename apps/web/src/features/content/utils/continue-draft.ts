import { apiRequest, type ApiResult } from "@/shared/api/client";
import { type MissionForm } from "./add-content";
import { type Planet, type PlanetForm, type SavedVideo } from "./add-planet";
import { type StoryForm } from "./add-story";
import { type StoryIds } from "./story-body";
import { stepsOf } from "./story-saving";
import { type ApiMission, missionFormOf } from "./edit-mission";
import { type ApiPlanet, planetFormOf } from "./edit-planet";
import { loadStory } from "./story-editor";

// Drafts' "Continue editing" (tibyan v2, "content admin" · 13 · Drafts): a saved draft back in the
// form it was made in. A mission, Faith or Manners lesson opens in Add content; a story, with its
// missions, in Building a Story. In review's "Edit and resend" opens rejected content the same way.

/** What waits for the reviewer: it is taken back once a change is saved, not when it is opened. */
const WAITING: readonly string[] = ["in_review", "approved"];
/** What the author can still change: everything that is not published. */
const EDITABLE: readonly string[] = ["draft", "rejected", ...WAITING];

/** A mission, or a Faith or Manners lesson, as Add content holds it. */
export type OpenedDraft = { waiting: boolean } & (
  | { kind: "task"; id: string; form: MissionForm; savedAt: string }
  | {
      kind: "planet";
      id: string;
      planet: Planet;
      form: PlanetForm;
      savedAt: string;
      video: SavedVideo | null;
    }
);

const notFound = { ok: false, error: { kind: "not-found", status: 404 } } as const;

/** GET /content/:id: an unpublished task or Faith or Manners lesson; anything else is not found. */
export async function loadDraft(token: string, id: string): Promise<ApiResult<OpenedDraft>> {
  const found = await apiRequest<{ content: ApiMission & ApiPlanet }>(
    `/api/v1/content/${encodeURIComponent(id)}`,
    { token },
  );
  if (!found.ok) return found;
  const content = found.data.content;
  if (!EDITABLE.includes(content.status)) return notFound;
  const waiting = WAITING.includes(content.status);
  if (content.type === "task") {
    const form = missionFormOf(content);
    return { ok: true, data: { waiting, kind: "task", id, form, savedAt: content.updatedAt } };
  }
  const planet =
    content.domain === "faith" || content.domain === "character" ? content.domain : null;
  if (content.type !== "lesson" || !planet) return notFound;
  return {
    ok: true,
    data: {
      waiting,
      kind: "planet",
      id,
      planet,
      form: planetFormOf(content),
      savedAt: content.updatedAt,
      video: content.video ?? null,
    },
  };
}

/** A story as Building a Story holds it: the story, its missions and their ids. */
export type OpenedStory = {
  /** The story or one of its missions waits for the reviewer. */
  waiting: boolean;
  form: StoryForm;
  ids: StoryIds;
  savedAt: string;
  video: SavedVideo | null;
};

/** The unpublished story with its package and missions. */
export async function loadStoryDraft(token: string, id: string): Promise<ApiResult<OpenedStory>> {
  const result = await loadStory(token, id);
  if (!result.ok) return result;
  const { form, ids, meta } = result.data;
  if (!EDITABLE.includes(meta.status)) return notFound;
  return {
    ok: true,
    data: {
      waiting: [meta.status, ...meta.missions].some((status) => WAITING.includes(status)),
      form: {
        title: form.title,
        arabicTitle: form.arabicTitle,
        ages: form.ages,
        // None for a story from before it had one: the Preview asks for it
        levels: form.levels,
        mission: form.mission,
        second: form.second,
        // Steps 2 and 4 from the package, or the story's own question and outcomes before it had one
        ...stepsOf(meta.rest, { ...form, arabicOutcomes: form.saved.arabic }),
      },
      ids,
      savedAt: meta.updatedAt,
      video: meta.video,
    },
  };
}
