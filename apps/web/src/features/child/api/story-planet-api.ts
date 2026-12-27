import { type ApiResult, apiDownload, apiRequest } from "@/shared/api/client";

// The Story planet's stories (Figma "Child World · 6–8", section 11): published stories for the
// child's age, with the video the Content admin uploaded. Only the fields the planet uses.

/** A story the planet can play. */
export type VideoStory = { id: string; title: string };

type ApiStory = {
  _id: string;
  title: string;
  type: string;
  domain: string;
  material?: { format: string };
  /** The video uploaded in Add content. */
  video?: { status: string };
  /** Whether the child finished it, when the list is asked for a child. */
  done?: boolean;
};

/** The most a report's text may have (docs/contracts/content-reports.md). */
export const REPORT_MAX = 500;

/**
 * The story as the planet plays it, or null: a story with no video has nothing to play there, and a
 * manners story has its own planet (section 13).
 */
export function toVideoStory(story: ApiStory): VideoStory | null {
  const plays =
    story.type === "story" &&
    story.domain !== "character" &&
    (story.material?.format === "video" || story.video?.status === "ready");
  return plays ? { id: story._id, title: story.title } : null;
}

/** GET /content/:id?childId= — one story, or null when it is not for this planet. */
export async function getVideoStory(
  token: string,
  childId: string,
  storyId: string,
): Promise<ApiResult<VideoStory | null>> {
  const query = new URLSearchParams({ childId });
  const result = await apiRequest<{ content: ApiStory }>(
    `/api/v1/content/${encodeURIComponent(storyId)}?${query}`,
    { token },
  );
  return result.ok ? { ok: true, data: toVideoStory(result.data.content) } : result;
}

/**
 * GET /content?childId= — the newest Future skills story with a video that the child has not
 * finished; the newest one again once they finished them all, or null without one.
 */
export async function getLatestVideoStory(
  token: string,
  childId: string,
): Promise<ApiResult<VideoStory | null>> {
  const query = new URLSearchParams({
    childId,
    type: "story",
    domain: "future_skills",
    limit: "100",
  });
  const result = await apiRequest<{ items: ApiStory[] }>(`/api/v1/content?${query}`, { token });
  if (!result.ok) return result;
  // The API sends the newest first.
  const playable = result.data.items.filter((item) => toVideoStory(item));
  const next = playable.find((item) => !item.done) ?? playable[0];
  return { ok: true, data: next ? toVideoStory(next) : null };
}

/** GET /content/:id/media?childId= — the video. It needs the token, so it is fetched whole. */
export async function getStoryVideo(
  token: string,
  childId: string,
  storyId: string,
): Promise<ApiResult<Blob>> {
  const query = new URLSearchParams({ childId });
  const result = await apiDownload(
    `/api/v1/content/${encodeURIComponent(storyId)}/media?${query}`,
    token,
  );
  return result.ok ? { ok: true, data: result.data.blob } : result;
}

/** POST /content/:id/reports — tells the content team what was wrong, in the child's words. */
export async function reportStory(
  token: string,
  storyId: string,
  problem: string,
  when: string,
): Promise<ApiResult<void>> {
  const details = [problem.trim(), when.trim()].filter(Boolean).join("\n").slice(0, REPORT_MAX);
  const result = await apiRequest<unknown>(
    `/api/v1/content/${encodeURIComponent(storyId)}/reports`,
    { method: "POST", token, body: { reason: "other", details } },
  );
  return result.ok ? { ok: true, data: undefined } : result;
}
