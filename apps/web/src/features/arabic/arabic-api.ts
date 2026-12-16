import { type ApiResult, apiRequest } from "@/lib/api/client";

// The Arabic track (BE-07): letters and the meanings of words. The content comes from the API, never
// from this app. The right answer stays in the API, which marks each answer. The Arabic planet's day
// (GET .../arabic/today) gives the child's level and today's letters, each with its question
// ("Which letter do you hear?") and Ismail's recordings of its name and sound, once the API has them
// (LETTER_AUDIO_DIR).

/** A text in both interface languages. */
export type Words = { ar: string; en: string };

export type ArabicChoice = Words & { id: string };

/** A question about a letter ("Which letter do you hear?"), with its sound when it has one. */
export type LetterQuestion = {
  code: string;
  prompt: Words;
  audioUrl?: string;
  choices: ArabicChoice[];
};

export type ArabicLetter = {
  code: string;
  letter: string;
  name: Words;
  /** The letter's sound ("ba"). */
  audioUrl?: string;
  /** The letter's name ("baa"). */
  nameAudioUrl?: string;
  questions?: LetterQuestion[];
  /** Today's letters only: the child traced it. */
  finished?: boolean;
};

/** One of a word's letters, to spell it by its name. */
export type SpelledLetter = { code: string; letter: string; name: Words; nameAudioUrl?: string };

/** "What does this word mean?": a vowelled word and its possible meanings. */
export type MeaningItem = {
  code: string;
  word: string;
  audioUrl?: string;
  choices: ArabicChoice[];
};

/** A word of the day: spelled by its letters' names, read aloud, then its meaning. */
export type ArabicWord = {
  code: string;
  word: string;
  meaning: Words;
  letters: SpelledLetter[];
  meaningQuestion?: MeaningItem;
  /** How many times the child read it. */
  tries: number;
  /** Read right, or read three times. */
  finished: boolean;
};

/** The Arabic planet's level, from the child's Arabic level: null before the placement test. */
export type ArabicLevel = "letters" | "words" | "sentences" | null;

export type ArabicDay = { level: ArabicLevel; letters: ArabicLetter[]; words: ArabicWord[] };

/** How many items of a stage the child has done. */
type StageProgress = { items: number; done: number; tries: number };
export type ArabicProgress = Record<"letters" | "words" | "meanings", StageProgress>;

/** A saved step: whether it was right, and the XP it just gave (0 for nothing new). */
export type StepResult = { correct: boolean; xp: number };

const arabicPath = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}/arabic`;

async function listItems<T>(token: string, childId: string, stage: "letters" | "meanings") {
  const result = await apiRequest<{ items: T[] }>(`${arabicPath(childId)}/items?stage=${stage}`, {
    token,
  });
  return result.ok ? ({ ok: true, data: result.data.items } as const) : result;
}

/** The letters, in their order (GET /children/:id/arabic/items?stage=letters). */
export const listLetters = (token: string, childId: string): Promise<ApiResult<ArabicLetter[]>> =>
  listItems<ArabicLetter>(token, childId, "letters");

/** The word meanings, without their answers (GET /children/:id/arabic/items?stage=meanings). */
export const listMeanings = (token: string, childId: string): Promise<ApiResult<MeaningItem[]>> =>
  listItems<MeaningItem>(token, childId, "meanings");

/** The child's level and today's items (GET /children/:id/arabic/today). */
export async function getArabicToday(
  token: string,
  childId: string,
): Promise<ApiResult<ArabicDay>> {
  const result = await apiRequest<{ level: ArabicLevel; items: unknown[] }>(
    `${arabicPath(childId)}/today`,
    { token },
  );
  if (!result.ok) return result;
  const { level, items } = result.data;
  return {
    ok: true,
    data: {
      level,
      letters: level === "letters" ? (items as ArabicLetter[]) : [],
      words: level === "words" ? (items as ArabicWord[]) : [],
    },
  };
}

/** What the child has done in each stage (GET /children/:id/arabic/progress). */
export async function getArabicProgress(
  token: string,
  childId: string,
): Promise<ApiResult<ArabicProgress>> {
  const result = await apiRequest<{ progress: ArabicProgress }>(`${arabicPath(childId)}/progress`, {
    token,
  });
  return result.ok ? { ok: true, data: result.data.progress } : result;
}

async function saveStep(
  token: string,
  path: string,
  body: { clientAttemptId: string; choice?: string },
): Promise<ApiResult<StepResult>> {
  const result = await apiRequest<{
    attempt: { correct: boolean };
    reward?: { xp: number } | null;
  }>(path, { method: "POST", token, body });
  if (!result.ok) return result;
  return {
    ok: true,
    data: { correct: result.data.attempt.correct, xp: result.data.reward?.xp ?? 0 },
  };
}

/** A letter traced (POST .../arabic/letters/:code/complete). The same attempt id is one step. */
export const completeLetter = (
  token: string,
  childId: string,
  code: string,
  clientAttemptId: string,
) =>
  saveStep(token, `${arabicPath(childId)}/letters/${encodeURIComponent(code)}/complete`, {
    clientAttemptId,
  });

/** An answer to a letter's question or a word's meaning (POST .../arabic/<kind>/:code/answer). */
export const answerArabic = (
  token: string,
  childId: string,
  kind: "questions" | "meanings",
  code: string,
  choice: string,
  clientAttemptId: string,
) =>
  saveStep(token, `${arabicPath(childId)}/${kind}/${encodeURIComponent(code)}/answer`, {
    clientAttemptId,
    choice,
  });

/**
 * A word read aloud: "checked" (accepted, or not recognised: "uncertain", read again), or "unclear"
 * when the recording could not be heard (not a try in the API).
 */
export type WordCheck =
  { kind: "checked"; accepted: boolean; tries: number; xp: number } | { kind: "unclear" };

/** Uploads one reading of a word (POST .../arabic/words/:code/attempts); never stored as audio. */
export async function readWord(
  token: string,
  childId: string,
  code: string,
  recording: { audio: Blob; clientAttemptId: string },
): Promise<ApiResult<WordCheck>> {
  const form = new FormData();
  form.set("clientAttemptId", recording.clientAttemptId);
  form.set(
    "audio",
    recording.audio,
    recording.audio.type.includes("mp4") ? "word.m4a" : "word.webm",
  );
  const result = await apiRequest<{
    status: string;
    attempt?: { decision: string | null };
    tries?: number;
    reward?: { xp: number } | null;
  }>(`${arabicPath(childId)}/words/${encodeURIComponent(code)}/attempts`, {
    method: "POST",
    token,
    body: form,
  });
  if (!result.ok) return result;
  if (result.data.status === "record_again" || !result.data.attempt) {
    return { ok: true, data: { kind: "unclear" } };
  }
  return {
    ok: true,
    data: {
      kind: "checked",
      accepted: result.data.attempt.decision === "accepted",
      tries: result.data.tries ?? 0,
      xp: result.data.reward?.xp ?? 0,
    },
  };
}
