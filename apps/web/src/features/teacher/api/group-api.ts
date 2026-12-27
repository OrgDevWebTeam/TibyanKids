import { type ApiResult, apiRequest } from "@/shared/api/client";
import { type JoinResult, toJoinResult } from "./lesson-api";
import { type TeacherChild, toChild } from "./teacher-api";
import { type SessionRecording } from "./past-lessons-api";
import { type Subject } from "./bookings-api";

// The teacher's group sessions (docs/contracts/lessons.md, Group sessions): planned once, with a
// title and a Google Meet link; the parents of the teacher's students book the seats. Once it is
// over the teacher uploads its recording.

const BASE = "/api/v1/teacher/group-sessions";
/** The address of a group session. */
const sessionPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

export type AgeBand = "6-8" | "9-11" | "12-14";
export const AGE_BANDS: AgeBand[] = ["6-8", "9-11", "12-14"];

/** The API's limits (GROUP_LIMITS). */
export const GROUP_LIMITS = { title: 100, minSeats: 2, maxSeats: 100, daysAhead: 90 } as const;

/** The lengths the form offers, in minutes; the API takes 15 to 120. */
export const GROUP_MINUTES = [15, 30, 45, 60, 90, 120];

export type TeacherGroupSession = {
  id: string;
  title: string;
  subject: Subject;
  /** null is every age. */
  ageBand: AgeBand | null;
  startsAt: string;
  endsAt: string;
  seats: number;
  seatsLeft: number;
  /** The children with a seat whom the teacher may still see. */
  children: TeacherChild[];
  /** Only on a session that is not over. */
  meetingUrl: string | null;
};

/** A group session that is over. */
export type PastGroupSession = TeacherGroupSession & {
  recording: SessionRecording | null;
  /** Children were in it and the teacher has not uploaded its recording yet. */
  needsRecording: boolean;
};

type ApiGroupSession = Omit<TeacherGroupSession, "children" | "meetingUrl"> & {
  children: { id: string; name: string; nickname: string | null }[];
  meetingUrl?: string | null;
  recording?: SessionRecording | null;
  needsRecording?: boolean;
};

/** A group session as the pages use it. */
const toGroupSession = (api: ApiGroupSession): TeacherGroupSession => ({
  id: api.id,
  title: api.title,
  subject: api.subject,
  ageBand: api.ageBand,
  startsAt: api.startsAt,
  endsAt: api.endsAt,
  seats: api.seats,
  seatsLeft: api.seatsLeft,
  children: api.children.map(toChild),
  meetingUrl: api.meetingUrl ?? null,
});

/** The teacher's group sessions that are not over, soonest first. */
export async function listGroupSessions(token: string): Promise<ApiResult<TeacherGroupSession[]>> {
  const result = await apiRequest<{ sessions: ApiGroupSession[] }>(BASE, { token });
  return result.ok ? { ok: true, data: result.data.sessions.map(toGroupSession) } : result;
}

/** Those of the last 28 days that are over, newest first (GET .../group-sessions/past). */
export async function listPastGroupSessions(token: string): Promise<ApiResult<PastGroupSession[]>> {
  const result = await apiRequest<{ sessions: ApiGroupSession[] }>(`${BASE}/past`, { token });
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.sessions.map((session) => ({
      ...toGroupSession(session),
      recording: session.recording ?? null,
      needsRecording: session.needsRecording === true,
    })),
  };
}

/** The form of a new group session, as typed. Times are in the family time zone. */
export type GroupDraft = {
  title: string;
  url: string;
  /** "YYYY-MM-DD" and "HH:MM", as the browser's date and time fields give them. */
  date: string;
  time: string;
  minutes: number;
  subject: Subject;
  ageBand: AgeBand | null;
  /** As typed in the number field. */
  seats: string;
};

/** What creating a session, or changing its link, came to. */
export type GroupAnswer = "done" | "link-taken" | "time-taken" | "too-late" | "gone" | "failed";

/** Reads the API's answer. Pure, so it is easy to test. */
export function toGroupAnswer(result: ApiResult<unknown>): GroupAnswer {
  if (result.ok) return "done";
  if (result.error.code === "link_taken") return "link-taken";
  if (result.error.code === "time_taken") return "time-taken";
  if (result.error.code === "too_late") return "too-late";
  return result.error.status === 404 ? "gone" : "failed";
}

/** Plans a group session. `start` is the draft's date and time, in milliseconds. */
export async function createGroupSession(
  token: string,
  draft: GroupDraft,
  start: number,
): Promise<GroupAnswer> {
  const { minutes, subject, ageBand } = draft;
  return toGroupAnswer(
    await apiRequest<unknown>(BASE, {
      method: "POST",
      token,
      body: {
        title: draft.title.trim(),
        meetingUrl: draft.url.trim(),
        startsAt: new Date(start).toISOString(),
        minutes,
        subject,
        ageBand,
        seats: Number(draft.seats),
      },
    }),
  );
}

/** Changes the session's Google Meet link (PUT .../meeting-link). */
export async function saveGroupLink(token: string, id: string, url: string): Promise<GroupAnswer> {
  return toGroupAnswer(
    await apiRequest<unknown>(`${sessionPath(id)}/meeting-link`, {
      method: "PUT",
      token,
      body: { url },
    }),
  );
}

/** Cancels a session, until 15 minutes before it; the parents are told (PATCH .../cancel). */
export async function cancelGroupSession(token: string, id: string): Promise<GroupAnswer> {
  return toGroupAnswer(
    await apiRequest<unknown>(`${sessionPath(id)}/cancel`, { method: "PATCH", token }),
  );
}

/** The session's room (POST .../room). The API writes the join down. */
export async function joinGroupSession(token: string, id: string): Promise<JoinResult> {
  return toJoinResult(
    await apiRequest<{ room: { url: string } }>(`${sessionPath(id)}/room`, {
      method: "POST",
      token,
    }),
  );
}
