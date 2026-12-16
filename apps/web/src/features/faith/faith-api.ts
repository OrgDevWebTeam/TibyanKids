import { type ApiResult, apiRequest } from "@/lib/api/client";

// The Faith planet's lessons. The Content admin writes them, never this app, and the right answer
// stays in the API. The API has no Faith lessons yet: these are the names the planet is ready for.

/** A text in both interface languages. */
type Words = { ar: string; en: string };

/** A question ("In wudu’, what do we wash first?"), with its sound when it has one. */
export type FaithQuestion = {
  code: string;
  prompt: Words;
  audioUrl?: string;
  choices: (Words & { id: string })[];
};

/** One lesson ("Wudu’"): its name and its questions, in order. */
export type FaithLesson = { id: string; title: Words; questions: FaithQuestion[] };

const faithPath = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}/faith`;

/**
 * The child's next lesson (GET /children/:id/faith/lesson), or null when there is none. An API
 * without Faith lessons answers 404, which is none too.
 */
export async function getFaithLesson(
  token: string,
  childId: string,
): Promise<ApiResult<FaithLesson | null>> {
  const result = await apiRequest<{ lesson: FaithLesson | null }>(`${faithPath(childId)}/lesson`, {
    token,
  });
  if (result.ok) return { ok: true, data: result.data.lesson };
  return result.error.kind === "not-found" ? { ok: true, data: null } : result;
}

/** An answer, and the XP it just gave (POST .../faith/questions/:code/answer). The same attempt id is one answer. */
export async function answerFaith(
  token: string,
  childId: string,
  code: string,
  choice: string,
  clientAttemptId: string,
): Promise<ApiResult<{ correct: boolean; xp: number }>> {
  const result = await apiRequest<{
    attempt: { correct: boolean };
    reward?: { xp: number } | null;
  }>(`${faithPath(childId)}/questions/${encodeURIComponent(code)}/answer`, {
    method: "POST",
    token,
    body: { clientAttemptId, choice },
  });
  if (!result.ok) return result;
  return {
    ok: true,
    data: { correct: result.data.attempt.correct, xp: result.data.reward?.xp ?? 0 },
  };
}
