import { type ApiResult, apiRequest } from "@/lib/api/client";
import { type ApiLessonNote, type LessonNote, toLessonNote } from "./teacher-api";

// One lesson of the teacher's (Reserved sessions · Session details): its Google Meet room for Join
// and its title (docs/contracts/lessons.md), and the note to the parent after it (SessionNote,
// from Osama's #216).

const BASE = "/api/v1/teacher";
export const MEET_LINK = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;
const lessonPath = (bookingId: string) => `${BASE}/bookings/${encodeURIComponent(bookingId)}`;

/** What pressing Join came to: the link to open, or why there is none. */
export type JoinResult =
  { status: "open"; url: string } | { status: "closed" | "no_link" | "failed" };

export function toJoinResult(result: ApiResult<{ room: { url: string } }>): JoinResult {
  if (result.ok) {
    const { url } = result.data.room;
    return MEET_LINK.test(url) ? { status: "open", url } : { status: "failed" };
  }
  if (result.error.status === 409 && result.error.code === "room_closed")
    return { status: "closed" };
  if (result.error.status === 409 && result.error.code === "no_link") return { status: "no_link" };
  return { status: "failed" };
}

/** The lesson's room (POST /teacher/bookings/:id/room). The API writes the join down. */
export async function joinLesson(token: string, bookingId: string): Promise<JoinResult> {
  return toJoinResult(
    await apiRequest<{ room: { url: string } }>(`${lessonPath(bookingId)}/room`, {
      method: "POST",
      token,
    }),
  );
}

/** Saves the title of one lesson (PUT .../lessons/:date/topic); the parent and child see it. */
export async function saveLessonTitle(
  token: string,
  bookingId: string,
  date: string,
  topic: string,
): Promise<ApiResult<string>> {
  const result = await apiRequest<{ lesson: { topic: string | null } }>(
    `${lessonPath(bookingId)}/lessons/${encodeURIComponent(date)}/topic`,
    { method: "PUT", token, body: { topic } },
  );
  return result.ok ? { ok: true, data: result.data.lesson.topic ?? topic } : result;
}

/**
 * Sends the parent the note about one past lesson (PUT .../lessons/:date/note). 409 once the parent
 * replied, or before the lesson is over.
 */
export async function sendLessonNote(
  token: string,
  lesson: { bookingId: string; date: string },
  text: string,
): Promise<ApiResult<LessonNote>> {
  const result = await apiRequest<{ note: ApiLessonNote }>(
    `${lessonPath(lesson.bookingId)}/lessons/${encodeURIComponent(lesson.date)}/note`,
    { method: "PUT", token, body: { text } },
  );
  return result.ok ? { ok: true, data: toLessonNote(result.data.note) } : result;
}

/** The teacher read the parent's reply (PATCH /teacher/session-notes/:noteId/read). */
export async function markReplyRead(token: string, noteId: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(
    `${BASE}/session-notes/${encodeURIComponent(noteId)}/read`,
    { method: "PATCH", token },
  );
  return result.ok ? { ok: true, data: undefined } : result;
}
