import type { AiDecision, AiFinding } from "@tibyan/contracts/ai";
import { type ApiResult, apiDownload, apiRequest, apiUrl } from "@/lib/api/client";

// The Quran session (BE-01, BE-02, FE-01): the child recites a surah of the prototype ayah by
// ayah, for 10 minutes at most. Each recording is uploaded and checked (an AI model that may make
// mistakes, FE-15), then counted in the session: "accepted" or "uncertain" moves on ("uncertain"
// goes to the teacher), "error" stays on the same ayah. 403 until the parent's consent is recorded.
// The reference recitation (Sheikh Al-Husary, licence confirmed, docs/ai/model-register.md) plays
// when the API serves it, that is when its REFERENCE_AUDIO_DIR is set.

/** The surahs of the prototype and their number of ayat (apps/api recitationValidation.js). */
export const PROTOTYPE_SURAHS = { 1: 7, 108: 3, 112: 4, 113: 5, 114: 6 } as const;
export type PrototypeSurah = keyof typeof PROTOTYPE_SURAHS;

/** One of the 25 ayat, with the reference text the API serves (not typed by us). */
export type Ayah = {
  surah: number;
  ayah: number;
  surahNameAr: string;
  surahNameEn: string;
  text: string;
};

export type SessionStatus = "active" | "completed" | "incomplete";

export type QuranSession = {
  id: string;
  surah: number;
  ayatInSurah: number;
  /** The content admin's plan for the child's level: the session's first and last ayah. */
  firstAyah?: number;
  lastAyah?: number;
  status: SessionStatus;
  currentAyah: number;
  /** 0 once the session is over. */
  secondsLeft: number;
  /** Ayat the teacher will check: the tries ran out, or the AI gave no answer. */
  forTeacher: number[];
  /**
   * Every counted recording of the session, oldest first. `aiFailed`: the AI gave no answer, so its
   * "uncertain" moved on instead of asking for the ayah again.
   */
  tries: { ayah: number; decision: AiDecision; aiFailed: boolean }[];
  /** Every recording the checker could not hear clearly, oldest first. They count as tries. */
  unclearTries: { ayah: number }[];
};

/** What the checker said about one recording. */
export type RecitationCheck =
  | { kind: "checked"; attemptId: string; decision: AiDecision; findings: AiFinding[] }
  /**
   * Too quiet, too short, too noisy or too long: not an attempt, record again. `session` when the
   * session counted it as a try (it may have moved on), and `xp` what the surah gave when that
   * completed it.
   */
  | { kind: "record-again"; reason: string; session?: QuranSession; xp?: number };

/** The level the checker is strict at; the app sends it until the session engine decides it. */
export type RecitationLevel = "beginner" | "intermediate" | "advanced";

/**
 * The checker's level for a child's Quran level (0–5), as the API counts it for the level-up
 * (apps/api/src/quran/levelUp.js, recitationLevelFor): 0–1 beginner, 2–3 intermediate, 4–5
 * advanced. A child without a level yet is a beginner. Sending "beginner" for every child kept
 * the pronunciation check (policy v1) off and children from level 2 up from ever levelling up.
 */
export function recitationLevel(quranLevel: number | undefined): RecitationLevel {
  if (quranLevel === undefined || quranLevel <= 1) return "beginner";
  if (quranLevel <= 3) return "intermediate";
  return "advanced";
}

const childPath = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}`;

export function toSession(session: QuranSession): QuranSession {
  const { id, surah, ayatInSurah, status, currentAyah, secondsLeft, forTeacher } = session;
  const firstAyah = session.firstAyah ?? 1;
  const lastAyah = session.lastAyah ?? ayatInSurah;
  const tries = (session.tries ?? []).map(({ ayah, decision, aiFailed }) => ({
    ayah,
    decision,
    aiFailed: aiFailed ?? false,
  }));
  const unclearTries = (session.unclearTries ?? []).map(({ ayah }) => ({ ayah }));
  return {
    id,
    surah,
    ayatInSurah,
    firstAyah,
    lastAyah,
    status,
    currentAyah,
    secondsLeft,
    forTeacher,
    tries,
    unclearTries,
  };
}

/** The 25 ayat of the prototype (GET /api/v1/quran/ayat). */
export async function listAyat(token: string): Promise<ApiResult<Ayah[]>> {
  const result = await apiRequest<{ ayat: Ayah[] }>("/api/v1/quran/ayat", { token });
  return result.ok
    ? {
        ok: true,
        data: result.data.ayat.map(({ surah, ayah, surahNameAr, surahNameEn, text }) => ({
          surah,
          ayah,
          surahNameAr,
          surahNameEn,
          text,
        })),
      }
    : result;
}

/**
 * Starts a session of a surah, resumes where an unfinished one stopped, or gives back the one
 * running (POST /children/:id/quran-sessions). 409 when a session of another surah is running.
 */
export async function startQuranSession(
  token: string,
  childId: string,
  surah: number,
): Promise<ApiResult<QuranSession>> {
  const result = await apiRequest<{ session: QuranSession }>(
    `${childPath(childId)}/quran-sessions`,
    { method: "POST", token, body: { surah } },
  );
  return result.ok ? { ok: true, data: toSession(result.data.session) } : result;
}

/**
 * "Continue" after a session (POST /children/:id/quran-sessions/continue): the running session, or
 * a new one of the surah that follows on from the last (the same one when its time ran out).
 */
export async function continueQuranSession(
  token: string,
  childId: string,
): Promise<ApiResult<QuranSession>> {
  const result = await apiRequest<{ session: QuranSession }>(
    `${childPath(childId)}/quran-sessions/continue`,
    { method: "POST", token },
  );
  return result.ok ? { ok: true, data: toSession(result.data.session) } : result;
}

/** The running session, or null (GET /children/:id/quran-sessions/current). */
export async function getCurrentQuranSession(
  token: string,
  childId: string,
): Promise<ApiResult<QuranSession | null>> {
  const result = await apiRequest<{ session: QuranSession | null }>(
    `${childPath(childId)}/quran-sessions/current`,
    { token },
  );
  if (!result.ok) return result;
  return { ok: true, data: result.data.session ? toSession(result.data.session) : null };
}

type UploadedAttempt = {
  status: string;
  reason?: string;
  session?: QuranSession;
  reward?: { xp: number } | null;
  attempt?: { _id: string; result: { decision: AiDecision; findings: AiFinding[] } };
};

/**
 * Uploads one recording of the ayah to be checked (POST /children/:id/recitation-attempts).
 * `clientAttemptId` is made once per recording, so sending it again is the same attempt. With
 * `sessionId`, a recording that cannot be checked counts as a try in that session.
 */
export async function uploadRecitation(
  token: string,
  childId: string,
  recording: {
    audio: Blob;
    clientAttemptId: string;
    surah: number;
    ayah: number;
    level: RecitationLevel;
    sessionId?: string;
  },
): Promise<ApiResult<RecitationCheck>> {
  const form = new FormData();
  form.set("clientAttemptId", recording.clientAttemptId);
  if (recording.sessionId) form.set("sessionId", recording.sessionId);
  form.set("surah", String(recording.surah));
  form.set("ayah", String(recording.ayah));
  form.set("level", recording.level);
  form.set(
    "audio",
    recording.audio,
    recording.audio.type.includes("mp4") ? "recitation.m4a" : "recitation.webm",
  );

  const result = await apiRequest<UploadedAttempt>(`${childPath(childId)}/recitation-attempts`, {
    method: "POST",
    token,
    body: form,
  });
  return toRecitationCheck(result);
}

/** "Record again", with the session when it counted the recording. */
function recordAgain(
  reason: unknown,
  session: unknown,
  reward: unknown,
): ApiResult<RecitationCheck> {
  const counted =
    session && typeof session === "object" ? toSession(session as QuranSession) : null;
  const xp = (reward as { xp?: number } | null | undefined)?.xp;
  return {
    ok: true,
    data: {
      kind: "record-again",
      reason: typeof reason === "string" ? reason : "",
      ...(counted ? { session: counted } : {}),
      ...(xp ? { xp } : {}),
    },
  };
}

/** Reads the upload's answer: checked, or record again (200 or 422 with `record_again`). */
export function toRecitationCheck(result: ApiResult<UploadedAttempt>): ApiResult<RecitationCheck> {
  if (!result.ok) {
    const { body } = result.error;
    if (body?.status === "record_again") return recordAgain(body.reason, body.session, body.reward);
    return result;
  }
  const { status, reason, attempt, session, reward } = result.data;
  if (status === "record_again" || !attempt) return recordAgain(reason, session, reward);
  return {
    ok: true,
    data: {
      kind: "checked",
      attemptId: attempt._id,
      decision: attempt.result.decision,
      findings: attempt.result.findings,
    },
  };
}

/**
 * Counts a checked attempt in the session, which moves it on or not (POST .../attempts). `xp` is
 * what the session earned when this attempt completed it, and 0 otherwise; `ayahXp` is the ayah's
 * own, the first time it is right.
 */
export async function countAttempt(
  token: string,
  childId: string,
  sessionId: string,
  attemptId: string,
): Promise<ApiResult<{ session: QuranSession; xp: number; ayahXp: number }>> {
  const result = await apiRequest<{
    session: QuranSession;
    reward?: { xp: number } | null;
    ayahReward?: { xp: number } | null;
  }>(`${childPath(childId)}/quran-sessions/${encodeURIComponent(sessionId)}/attempts`, {
    method: "POST",
    token,
    body: { attemptId },
  });
  if (!result.ok) return result;
  const { session, reward, ayahReward } = result.data;
  return {
    ok: true,
    data: { session: toSession(session), xp: reward?.xp ?? 0, ayahXp: ayahReward?.xp ?? 0 },
  };
}

/** When one word of the ayah is said in the reference recitation, in milliseconds. */
export type WordTiming = { startMs: number; endMs: number };

/** The reference recitation of one ayah: where it plays from, and its words in order. */
export type Recitation = { url: string; words: WordTiming[] };

/**
 * The reference recitation of one ayah (GET /api/v1/quran/ayat/:surah/:ayah), or null while the API
 * serves none (its REFERENCE_AUDIO_DIR is not set).
 */
export async function getReferenceAudio(
  token: string,
  surah: number,
  ayah: number,
): Promise<ApiResult<Recitation | null>> {
  const result = await apiRequest<{
    ayah: { audioUrl?: string | null; words?: WordTiming[] };
  }>(`/api/v1/quran/ayat/${surah}/${ayah}`, { token });
  if (!result.ok) return result;
  return { ok: true, data: toRecitation(result.data.ayah) };
}

/**
 * The pet's welcome with the child's name (GET /children/:id/name-clip), or null when there is none
 * yet: the API then makes it for the next visit. Any failure is null too: the welcome goes on
 * without the name.
 */
export async function getNameClip(
  token: string,
  childId: string,
  language: "ar" | "en",
): Promise<Blob | null> {
  const result = await apiDownload(
    `/api/v1/children/${childId}/name-clip?language=${language}`,
    token,
  );
  return result.ok ? result.data.blob : null;
}

/** The recitation in the API's answer, or null without audio or word timings. */
export function toRecitation(ayah: {
  audioUrl?: string | null;
  words?: WordTiming[];
}): Recitation | null {
  if (!ayah.audioUrl || !ayah.words?.length) return null;
  return {
    url: apiUrl(ayah.audioUrl),
    words: ayah.words.map(({ startMs, endMs }) => ({ startMs, endMs })),
  };
}
