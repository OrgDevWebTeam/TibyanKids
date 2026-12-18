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
  /** The text to read above the choices ("Placement · Quran"). */
  passage?: Words;
  /** The question's sound (HTTPS). */
  audioUrl?: string;
  choices: (Words & { id: string })[];
};

/** Where the child stands in one track. */
export type TrackPlacement =
  | { track: PlacementTrack; status: "not_started" }
  | { track: PlacementTrack; status: "in_progress"; id: string }
  | { track: PlacementTrack; status: "completed"; id: string; score: number; level: number };

/** An open test: its questions, in order, and the answers given before the child left it. */
export type OpenPlacement = {
  id: string;
  track: PlacementTrack;
  questions: PlacementQuestion[];
  savedAnswers: PlacementAnswer[];
};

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
  const result = await apiRequest<{
    placement: Omit<OpenPlacement, "savedAnswers"> & { savedAnswers?: PlacementAnswer[] };
  }>(placementPath(childId), { method: "POST", token, body: { track } });
  if (!result.ok) return result;
  const { id, questions, savedAnswers } = result.data.placement;
  return {
    ok: true,
    data: {
      id,
      track: result.data.placement.track,
      questions,
      savedAnswers: savedAnswers ?? [],
    },
  };
}

/**
 * Keeps one answer of the open test, so leaving it loses nothing (POST /children/:id/placement with
 * the answer, docs/contracts/child-dashboard.md). It is not marked until the test is sent.
 */
export const savePlacementAnswer = (
  token: string,
  childId: string,
  { id, track }: Pick<OpenPlacement, "id" | "track">,
  answer: PlacementAnswer,
): Promise<ApiResult<unknown>> =>
  apiRequest<unknown>(placementPath(childId), {
    method: "POST",
    token,
    body: { track, answer: { assessmentId: id, ...answer } },
  });

/**
 * The answers of the questions before the first open one: where the child goes on from. An answer
 * after a question they skipped is asked for again.
 */
export function givenAnswers({
  questions,
  savedAnswers,
}: Pick<OpenPlacement, "questions" | "savedAnswers">): PlacementAnswer[] {
  const given: PlacementAnswer[] = [];
  for (const { code, choices } of questions) {
    const saved = savedAnswers.find((answer) => answer.code === code);
    if (!saved || !choices.some((choice) => choice.id === saved.choice)) break;
    given.push({ code, choice: saved.choice });
  }
  return given;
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
