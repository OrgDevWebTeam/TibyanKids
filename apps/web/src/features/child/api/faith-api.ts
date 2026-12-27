import { type ApiResult, apiRequest } from "@/shared/api/client";

// The question lessons of the Faith and Character (Manners) planets. The Content admin writes them,
// never this app, and the right answer stays in the API.

/** A text in both interface languages. */
type Words = { ar: string; en: string };

/** A question ("In wudu’, what do we wash first?"), with its sound when it has one. */
export type FaithQuestion = {
  code: string;
  /** Answered right before, on any device; never in a lesson played again. */
  answered?: boolean;
  prompt: Words;
  audioUrl?: string;
  choices: (Words & { id: string })[];
  /** The second of the lesson's video that stops for it; without one it comes after the video. */
  at?: number;
};

/** One lesson ("Wudu’"): its name, the value it teaches ("Kindness") and its questions, in order. */
export type FaithLesson = {
  id: string;
  title: Words;
  value?: Words | null;
  /** The video the lesson starts with. */
  video?: { durationSeconds: number | null } | null;
  questions: FaithQuestion[];
};

/** The planets whose lessons are questions. */
export type QuestionPlanet = "faith" | "character";

const lessonPath = (childId: string, planet: QuestionPlanet) =>
  `/api/v1/children/${encodeURIComponent(childId)}/${planet}`;

// The lesson a task's Start named. Like the chosen story it stays in memory, so no id is in the
// address. The API then keeps it as the child's open lesson.
let asked: string | undefined;

/** The next lesson read is this one, if the child can open it. */
export function openLesson(lessonId: string) {
  asked = lessonId;
}

/**
 * The child's next lesson (GET /children/:id/faith/lesson or .../character/lesson), or null when
 * there is none. An API without these lessons answers 404, which is none too.
 */
export async function getFaithLesson(
  token: string,
  childId: string,
  planet: QuestionPlanet = "faith",
): Promise<ApiResult<FaithLesson | null>> {
  const query = asked ? `?open=${encodeURIComponent(asked)}` : "";
  asked = undefined;
  const result = await apiRequest<{ lesson: FaithLesson | null }>(
    `${lessonPath(childId, planet)}/lesson${query}`,
    { token },
  );
  if (result.ok) return { ok: true, data: result.data.lesson };
  return result.error.kind === "not-found" ? { ok: true, data: null } : result;
}

/** A lesson that is only a video was watched to its end (POST .../lesson/complete): the XP it gave. */
export async function completeLesson(
  token: string,
  childId: string,
  lessonId: string,
  planet: QuestionPlanet,
): Promise<ApiResult<{ xp: number }>> {
  const result = await apiRequest<{ reward?: { xp: number } | null }>(
    `${lessonPath(childId, planet)}/lesson/complete`,
    { method: "POST", token, body: { lessonId } },
  );
  return result.ok ? { ok: true, data: { xp: result.data.reward?.xp ?? 0 } } : result;
}

/** An answer, and the XP it just gave (POST .../questions/:code/answer). The same attempt id is one answer. */
export async function answerFaith(
  token: string,
  childId: string,
  code: string,
  choice: string,
  clientAttemptId: string,
  planet: QuestionPlanet = "faith",
): Promise<ApiResult<{ correct: boolean; xp: number }>> {
  const result = await apiRequest<{
    attempt: { correct: boolean };
    reward?: { xp: number } | null;
  }>(`${lessonPath(childId, planet)}/questions/${encodeURIComponent(code)}/answer`, {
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
