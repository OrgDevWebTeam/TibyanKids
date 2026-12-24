import { type ApiResult, apiRequest } from "@/lib/api/client";

// The placement test (BE-05, FE-05, docs/contracts/child-dashboard.md): an Arabic part, then a Quran
// part. The API leads it: it gives one item at a time, and each answer or reading returns the next
// one. The browser never sees a right answer, a rule or a level before the end. The level is only a
// starting point, never mastery. 403 until the parent's consent is recorded.

export type PlacementTrack = "arabic" | "quran";

/** The child's starting level, by name (docs/contracts/child-level.md). */
export type PlacementLevel = "beginner" | "intermediate" | "advanced";

/** The text of a question or a choice, in both interface languages. */
export type Words = { ar: string; en: string };

/** The parts of each track, in order. */
export type PlacementStep = "letters" | "words" | "reading" | "quran_circle" | "passage";

/** The ayah a question is about, or the one to read: the reference text. */
export type PlacementAyah = { surah: number; ayah: number; surahName: Words; text: string };

type ItemBase = { code: string; step: PlacementStep; prompt: Words };

/** A question with choices, in the order the API shuffled them. */
export type PlacementQuestion = ItemBase & {
  kind: "choice" | "listen_choice";
  /** The word or the letters the question is about. */
  text?: string;
  ayah?: PlacementAyah;
  /** The letter's recording, for "listen_choice": an API path. */
  audioUrl?: string;
  choices: (Words & { id: string })[];
};

/**
 * Why the last recording was not a reading (docs/contracts/child-dashboard.md). It was not counted,
 * and the same item is open again. no_microphone only ever closes an item.
 */
export type UnclearReason =
  | "silent"
  | "too_short"
  | "empty"
  | "unreadable"
  | "too_noisy"
  | "too_long"
  | "timed_out"
  | "ai_unavailable"
  | "no_microphone";

/** A word or an ayah to read aloud. */
export type PlacementReading = ItemBase & {
  kind: "read_word" | "read_ayah";
  word?: string;
  ayah?: PlacementAyah;
  /** The time for one reading. */
  seconds: number;
  /** The checker was not sure of the last reading heard: the same item once more. */
  readAgain: boolean;
  /** Why the last recording was not a reading, and how many were not (AI failures aside). */
  unclear: { reason: UnclearReason; count: number } | null;
  /** After three unclear recordings, the child may go on without the microphone. */
  offerWithoutMicrophone: boolean;
};

export type PlacementItem = PlacementQuestion | PlacementReading;

/** Where the child stands in one track. The levels come once no part is left. */
export type TrackPlacement =
  | { track: PlacementTrack; status: "not_started" }
  | { track: PlacementTrack; status: "in_progress"; id: string }
  | { track: PlacementTrack; status: "completed"; id: string; level?: number };

/** An open test, with its one open item. */
export type OpenPlacement = {
  id: string;
  track: PlacementTrack;
  status: "in_progress";
  item: PlacementItem;
  /** The item before could not be checked (the AI service failed twice), so the test went on. */
  notice?: "not_checked";
};

/** A finished part: another one follows, or the test is over and gives the child's level. */
export type DonePlacement = {
  id: string;
  track: PlacementTrack;
  status: "completed";
  next: PlacementTrack | null;
  level: PlacementLevel | null;
  /** The XP just earned (docs/contracts/rewards.md): 0 for nothing new, or when it is not known. */
  xp: number;
};

export type PlacementState = OpenPlacement | DonePlacement;

type ApiPlacement = {
  placement: OpenPlacement | (Omit<DonePlacement, "level" | "xp"> & { level?: PlacementLevel });
  reward?: { xp: number } | null;
};

export const isReading = (item: PlacementItem): item is PlacementReading =>
  item.kind === "read_word" || item.kind === "read_ayah";

/** The API's answer as the page uses it. */
export function toPlacementState({ placement, reward }: ApiPlacement): PlacementState {
  if (placement.status === "in_progress") return placement;
  return {
    ...placement,
    level: placement.level ?? null,
    xp: reward?.xp ?? 0,
  };
}

const placementPath = (childId: string) =>
  `/api/v1/children/${encodeURIComponent(childId)}/placement`;

async function send(token: string, path: string, body: object): Promise<ApiResult<PlacementState>> {
  const result = await apiRequest<ApiPlacement>(path, { method: "POST", token, body });
  return result.ok ? { ok: true, data: toPlacementState(result.data) } : result;
}

/** Each track's state (GET /children/:id/placement), in the order they are taken. */
export async function listPlacements(
  token: string,
  childId: string,
): Promise<ApiResult<TrackPlacement[]>> {
  const result = await apiRequest<{ tracks: TrackPlacement[] }>(placementPath(childId), { token });
  return result.ok ? { ok: true, data: result.data.tracks } : result;
}

/** Starts a track's test, or gives back its open item (POST /children/:id/placement). */
export const startPlacement = (token: string, childId: string, track: PlacementTrack) =>
  send(token, placementPath(childId), { track });

/** Answers the open question, and gets what comes next. */
export const answerPlacement = (
  token: string,
  childId: string,
  placementId: string,
  answer: { code: string; choice: string },
) => send(token, `${placementPath(childId)}/${encodeURIComponent(placementId)}/answers`, answer);

/**
 * Sends the open word or ayah as the child read it, and gets what comes next. The audio is what was
 * recorded, also when its time ran out; null means nothing was recorded before the time ran out.
 * withoutMicrophone: the child goes on without it, and the item counts as not heard. A connection
 * that failed is tried once more under the same id, so the API counts the reading once.
 */
export async function readPlacement(
  token: string,
  childId: string,
  placementId: string,
  code: string,
  audio: Blob | null,
  { withoutMicrophone = false }: { withoutMicrophone?: boolean } = {},
): Promise<ApiResult<PlacementState>> {
  const form = new FormData();
  form.set("clientAttemptId", crypto.randomUUID());
  if (withoutMicrophone) form.set("withoutMicrophone", "true");
  else if (audio) form.set("audio", audio, "reading");
  else form.set("timedOut", "true");
  const path = `${placementPath(childId)}/${encodeURIComponent(placementId)}/readings/${encodeURIComponent(code)}`;
  const sent = await send(token, path, form);
  return !sent.ok && sent.error.kind === "network" ? send(token, path, form) : sent;
}
