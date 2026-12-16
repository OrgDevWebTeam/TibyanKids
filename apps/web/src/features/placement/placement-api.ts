import { type ApiResult, apiRequest } from "@/lib/api/client";

// The placement test (BE-05, FE-05): one test per track, for the child's age band. The browser
// never sees the right answers: the API marks them and gives a starting level from 0 to 5, which
// is only a starting point, never mastery. 403 until the parent's consent is recorded.

export type PlacementTrack = "quran" | "arabic";

/** The text of a question or a choice, in both interface languages. */
export type Words = { ar: string; en: string };

export type PlacementQuestion = {
  code: string;
  prompt: Words;
  choices: (Words & { id: string })[];
};

/** Where the child stands in one track. */
export type TrackPlacement =
  | { track: PlacementTrack; status: "not_started" }
  | { track: PlacementTrack; status: "in_progress"; id: string }
  | { track: PlacementTrack; status: "completed"; id: string; score: number; level: number };

/** An open test: its questions, in order. */
export type OpenPlacement = { id: string; track: PlacementTrack; questions: PlacementQuestion[] };

/** A finished test: the share of right answers (0–100) and the starting level (0–5). */
export type PlacementResult = {
  track: PlacementTrack;
  score: number;
  level: number;
  right: number;
  total: number;
  /** The XP just earned (docs/contracts/rewards.md): 0 for nothing new, or when it is not known. */
  xp: number;
};

/** One answer: the question's code and the chosen choice's id. */
export type PlacementAnswer = { code: string; choice: string };

const placementPath = (childId: string) =>
  `/api/v1/children/${encodeURIComponent(childId)}/placement`;

/** Each track's state (GET /children/:id/placement). */
export async function listPlacements(
  token: string,
  childId: string,
): Promise<ApiResult<TrackPlacement[]>> {
  const result = await apiRequest<{ tracks: TrackPlacement[] }>(placementPath(childId), { token });
  return result.ok ? { ok: true, data: result.data.tracks } : result;
}

/** Starts a track's test, or gives back the open one (POST /children/:id/placement). */
export async function startPlacement(
  token: string,
  childId: string,
  track: PlacementTrack,
): Promise<ApiResult<OpenPlacement>> {
  const result = await apiRequest<{ placement: OpenPlacement }>(placementPath(childId), {
    method: "POST",
    token,
    body: { track },
  });
  if (!result.ok) return result;
  const { id, questions } = result.data.placement;
  return { ok: true, data: { id, track: result.data.placement.track, questions } };
}

/** Sends every answer once and finishes the test (POST .../placement/:id/answers). */
export async function answerPlacement(
  token: string,
  childId: string,
  placementId: string,
  answers: PlacementAnswer[],
): Promise<ApiResult<PlacementResult>> {
  const result = await apiRequest<{
    placement: Omit<PlacementResult, "xp">;
    reward?: { xp: number } | null;
  }>(`${placementPath(childId)}/${encodeURIComponent(placementId)}/answers`, {
    method: "POST",
    token,
    body: { answers },
  });
  if (!result.ok) return result;
  const { track, score, level, right, total } = result.data.placement;
  const xp = result.data.reward?.xp ?? 0;
  return { ok: true, data: { track, score, level, right, total, xp } };
}
