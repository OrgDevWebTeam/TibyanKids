import { apiRequest, type ApiResult } from "@/lib/api/client";
import { type MissionForm } from "./add-content";
import { type Planet, type PlanetForm, type SavedVideo } from "./add-planet";
import { type StoryForm, type StoryIds, stepsOf } from "./add-story";
import { type ApiMission, missionFormOf } from "./edit-mission";
import { type ApiPlanet, planetFormOf } from "./edit-planet";
import { loadStory } from "./story-editor";

// Drafts' "Continue editing" (tibyan v2, "content admin" · 13 · Drafts): a saved draft back in the
// form it was made in. A mission, Faith or Manners lesson opens in Add content; a story, with its
// missions, in Building a Story. In review's "Edit and resend" opens rejected content the same way.

/** What the author can still change: a draft, or rejected content to fix and send again. */
const EDITABLE: readonly string[] = ["draft", "rejected"];

/** A mission, or a Faith or Manners lesson, as Add content holds it. */
export type OpenedDraft =
  | { kind: "task"; id: string; form: MissionForm; savedAt: string }
  | {
      kind: "planet";
      id: string;
      planet: Planet;
      form: PlanetForm;
      savedAt: string;
      video: SavedVideo | null;
    };

const notFound = { ok: false, error: { kind: "not-found", status: 404 } } as const;

/** GET /content/:id: a draft or rejected task or Faith or Manners lesson; anything else is not found. */
export async function loadDraft(token: string, id: string): Promise<ApiResult<OpenedDraft>> {
  const found = await apiRequest<{ content: ApiMission & ApiPlanet }>(
    `/api/v1/content/${encodeURIComponent(id)}`,
    { token },
  );
  if (!found.ok) return found;
  const content = found.data.content;
  if (!EDITABLE.includes(content.status)) return notFound;
  if (content.type === "task") {
    const form = missionFormOf(content);
    return { ok: true, data: { kind: "task", id, form, savedAt: content.updatedAt } };
  }
  const planet =
    content.domain === "faith" || content.domain === "character" ? content.domain : null;
  if (content.type !== "lesson" || !planet) return notFound;
  return {
    ok: true,
    data: {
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
  form: StoryForm;
  ids: StoryIds;
  savedAt: string;
  video: SavedVideo | null;
};

/** The draft story with its package and missions. */
export async function loadStoryDraft(token: string, id: string): Promise<ApiResult<OpenedStory>> {
  const result = await loadStory(token, id);
  if (!result.ok) return result;
  const { form, ids, meta } = result.data;
  if (!EDITABLE.includes(meta.status)) return notFound;
  return {
    ok: true,
    data: {
      form: {
        title: form.title,
        arabicTitle: form.arabicTitle,
        mission: form.mission,
        second: form.second,
        // Steps 2 and 4 from the package, or the story's own question and outcomes before it had one
        ...stepsOf(meta.rest, form),
      },
      ids,
      savedAt: meta.updatedAt,
      video: meta.video,
    },
  };
}
