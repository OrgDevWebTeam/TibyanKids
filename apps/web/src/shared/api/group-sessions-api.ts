import { type ApiResult, apiRequest } from "./client";
import { type Room, openRoomAt } from "./sessions-api";

// Group sessions (FE-09, docs/contracts/lessons.md): a teacher plans one, on one date, and a parent
// gives their child a seat. The API lists every teacher's: for a child those of their age, and all
// of them for a family with no child yet. Who else is coming is never told.

export type GroupSession = {
  id: string;
  title: string;
  subject: "quran" | "arabic";
  /** null is every age. */
  ageBand: "6-8" | "9-11" | "12-14" | null;
  startsAt: string;
  endsAt: string;
  seatsLeft: number;
  hasMeetingLink: boolean;
  teacherId: string;
  teacherName?: string;
  /** Whether this child has a seat. */
  enrolled: boolean;
  /** Whether the plan has a seat left for this child in that month. */
  inPlan: boolean;
};

type ApiGroupSession = Omit<GroupSession, "teacherId" | "teacherName" | "enrolled" | "inPlan"> & {
  /** Missing when it is not one child's list. */
  enrolled?: boolean;
  inPlan?: boolean;
  teacher: { id: string; name: string | null };
};

/** The address of the child's group sessions. */
const groupPath = (childId: string) =>
  `/api/v1/children/${encodeURIComponent(childId)}/group-sessions`;
/** The address of one group session. */
const sessionPath = (childId: string, sessionId: string) =>
  `${groupPath(childId)}/${encodeURIComponent(sessionId)}`;

/** The group sessions a child may join or is in (GET /api/v1/children/:id/group-sessions). */
export const listGroupSessions = (token: string, childId: string) =>
  readGroupSessions(token, groupPath(childId));

/** All those to come, before there is a child (GET /api/v1/families/me/group-sessions). */
export const listAllGroupSessions = (token: string) =>
  readGroupSessions(token, "/api/v1/families/me/group-sessions");

/** Reads group sessions. */
async function readGroupSessions(token: string, path: string): Promise<ApiResult<GroupSession[]>> {
  const result = await apiRequest<{ sessions: ApiGroupSession[] }>(path, { token });
  if (!result.ok) return result;
  return {
    ok: true,
    data: result.data.sessions.map((session) => ({
      id: session.id,
      title: session.title,
      subject: session.subject,
      ageBand: session.ageBand,
      startsAt: session.startsAt,
      endsAt: session.endsAt,
      seatsLeft: session.seatsLeft,
      hasMeetingLink: session.hasMeetingLink,
      enrolled: session.enrolled === true,
      inPlan: session.inPlan !== false,
      teacherId: session.teacher.id,
      ...(session.teacher.name ? { teacherName: session.teacher.name } : {}),
    })),
  };
}

// 409: full, started, or the child has a lesson then; 404: it was cancelled
/** Takes a seat for the child. */
export const takeSeat = (token: string, childId: string, sessionId: string) =>
  apiRequest<unknown>(`${sessionPath(childId, sessionId)}/enroll`, { method: "POST", token });

/** Gives the child's seat back (PATCH .../group-sessions/:id/leave). */
export const leaveSeat = (token: string, childId: string, sessionId: string) =>
  apiRequest<unknown>(`${sessionPath(childId, sessionId)}/leave`, { method: "PATCH", token });

/** The session's Google Meet room, for a child with a seat (POST .../group-sessions/:id/room). */
export const openGroupRoom = (
  token: string,
  childId: string,
  sessionId: string,
): Promise<ApiResult<Room>> => openRoomAt(token, `${sessionPath(childId, sessionId)}/room`);
