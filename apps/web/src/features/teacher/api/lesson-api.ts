import { type ApiResult, apiRequest } from "@/shared/api/client";
import {
  type ApiLessonNote,
  type LessonNote,
  type SessionRecording,
  toLessonNote,
} from "./past-lessons-api";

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
 * Saves the note about one past lesson as a draft (PUT .../lessons/:date/note). 409 once it was
 * submitted, or before the lesson is over.
 */
export async function saveLessonNote(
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

/** Deletes a note that was not submitted yet (DELETE .../lessons/:date/note). */
export const deleteLessonNote = (
  token: string,
  lesson: { bookingId: string; date: string },
): Promise<ApiResult<void>> =>
  apiRequest<void>(
    `${lessonPath(lesson.bookingId)}/lessons/${encodeURIComponent(lesson.date)}/note`,
    { method: "DELETE", token },
  );

/** What a teacher prepared after a session. A group session has no note here. */
export type Submitted = { note: LessonNote | null; recording: SessionRecording | null };

/**
 * Sends the note and the video of a session to the parent (POST .../submit). Neither can be changed
 * after that.
 */
export async function submitSession(
  token: string,
  session: { bookingId: string; date: string } | { groupSessionId: string },
): Promise<ApiResult<Submitted>> {
  const path =
    "groupSessionId" in session
      ? `${BASE}/group-sessions/${encodeURIComponent(session.groupSessionId)}`
      : `${lessonPath(session.bookingId)}/lessons/${encodeURIComponent(session.date)}`;
  const result = await apiRequest<{
    note?: ApiLessonNote | null;
    recording: SessionRecording | null;
  }>(`${path}/submit`, { method: "POST", token });
  if (!result.ok) return result;
  const { note, recording } = result.data;
  return { ok: true, data: { note: note ? toLessonNote(note) : null, recording } };
}

/** The teacher read the parent's reply (PATCH /teacher/session-notes/:noteId/read). */
export async function markReplyRead(token: string, noteId: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(
    `${BASE}/session-notes/${encodeURIComponent(noteId)}/read`,
    { method: "PATCH", token },
  );
  return result.ok ? { ok: true, data: undefined } : result;
}
