import { type ApiResult, apiRequest } from "@/lib/api/client";

// The Arabic track (BE-07): letters and the meanings of words. The content comes from the API, never
// from this app. The right answer stays in the API, which marks each answer. The letters' questions
// and every `audioUrl` are not in the API yet: the planet shows them once it sends them.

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
  audioUrl?: string;
  questions?: LetterQuestion[];
};

/** "What does this word mean?": a vowelled word and its possible meanings. */
export type MeaningItem = {
  code: string;
  word: string;
  audioUrl?: string;
  choices: ArabicChoice[];
};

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
