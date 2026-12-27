import { type ApiResult, apiRequest } from "./client";
import type { RecordedSession } from "./recording-api";
import { childPath, text } from "./sessions-api";

/** What the teacher wrote to the parent after a session, and the parent's one reply to it. */
export type SessionNote = {
  id: string;
  text: string;
  createdAt: string;
  reply: { text: string; createdAt: string } | null;
  /** When the parent first saw it; null while it is new. */
  readAt?: string | null;
};

/** A note the parent has neither seen nor answered. */
export const isNewNote = (note: SessionNote | null): note is SessionNote =>
  note !== null && note.readAt === null && note.reply === null;

/** The longest note and the longest reply the API takes. */
export const SESSION_NOTE_MAX_LENGTH = 1000;

/** One session a child already had: a weekly lesson, or a group session with its subject. */
export type PastSession = {
  id: string;
  kind: "weekly" | "group";
  childId: string;
  startsAt: string;
  endsAt: string;
  title: string | null;
  subject: "quran" | "arabic" | null;
  teacherName?: string;
  /** Null until the teacher writes one. */
  note: SessionNote | null;
  /** The teacher uploaded the video of this session: the parent can watch it. */
  recording?: RecordedSession;
};

type ApiPastSession = Pick<PastSession, "kind" | "startsAt" | "endsAt" | "title" | "subject"> & {
  note?: SessionNote | null;
  hasRecording?: boolean;
  date?: string;
  bookingId?: string;
  groupSessionId?: string;
  teacher: { name: string | null };
};

/**
 * The sessions a child had in the last 28 days, newest first, and the family's time zone to show
 * them in (GET /api/v1/children/:id/sessions/past), with the teacher's note about each and the
 * parent's reply, and whether the teacher uploaded the video of a lesson.
 */
export async function listPastSessions(
  token: string,
  childId: string,
): Promise<ApiResult<{ sessions: PastSession[]; familyTimeZone: string }>> {
  const result = await apiRequest<{ familyTimeZone: string; sessions: ApiPastSession[] }>(
    `${childPath(childId)}/sessions/past`,
    { token },
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      familyTimeZone: result.data.familyTimeZone,
      sessions: result.data.sessions.map(
        ({
          kind,
          startsAt,
          endsAt,
          title,
          subject,
          teacher,
          note,
          hasRecording,
          date,
          ...ids
        }) => ({
          id: `${ids.bookingId ?? ids.groupSessionId ?? ""}-${startsAt}`,
          kind,
          childId,
          startsAt,
          endsAt,
          title: text(title),
          subject,
          note: note ?? null,
          ...(teacher.name ? { teacherName: teacher.name } : {}),
          ...(hasRecording && ids.bookingId && date
            ? { recording: { bookingId: ids.bookingId, date } }
            : {}),
          ...(hasRecording && ids.groupSessionId
            ? { recording: { groupSessionId: ids.groupSessionId } }
            : {}),
        }),
      ),
    },
  };
}

/** Marks a child's notes as seen (PATCH /api/v1/children/:id/session-notes/read), 100 at most. */
export function markNotesRead(token: string, childId: string, noteIds: string[]) {
  return apiRequest(`${childPath(childId)}/session-notes/read`, {
    method: "PATCH",
    token,
    body: { noteIds: noteIds.slice(0, 100) },
  });
}

/**
 * The parent's one reply to a teacher's note (POST
 * /api/v1/children/:id/session-notes/:noteId/reply). The API answers 409 when there is one already.
 */
export async function replyToNote(
  token: string,
  childId: string,
  noteId: string,
  reply: string,
): Promise<ApiResult<SessionNote>> {
  const result = await apiRequest<{ note: SessionNote }>(
    `${childPath(childId)}/session-notes/${encodeURIComponent(noteId)}/reply`,
    { method: "POST", token, body: { text: reply } },
  );
  return result.ok ? { ok: true, data: result.data.note } : result;
}
