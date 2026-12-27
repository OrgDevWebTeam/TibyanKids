import { type ApiResult, apiRequest } from "@/shared/api/client";
import { BASE, type TeacherChild, type ApiChild, toChild } from "./teacher-api";
import type { NoteSource, Reading } from "./notes-api";

/** A lesson on the teacher's home: a weekly one-to-one lesson, or a group session. */
export type DashboardSession = {
  kind: "one_to_one" | "group";
  /** The booking, or the group session. */
  id: string;
  /** "YYYY-MM-DD" in the dashboard's time zone. */
  date: string;
  start: string;
  end: string;
  /** One-to-one: the lesson's topic, if any. Group: the session's title. */
  topic: string | null;
  child?: TeacherChild;
};

/** A recitation waiting for the teacher, as the dashboard lists it. */
export type DashboardRecitation = {
  id: string;
  source: NoteSource;
  surah: number | null;
  ayah: number | null;
  reading?: Reading;
  /** ISO time. */
  createdAt: string;
  child?: TeacherChild;
};

/** The newest message of a child's parent. */
export type ParentReply = {
  child?: TeacherChild;
  /** How many of the parent's messages the teacher has not read. */
  unread: number;
  text: string;
  hasVoice: boolean;
  /** ISO time. */
  createdAt: string;
};

/** The teacher's home (GET /api/v1/teacher/dashboard, docs/contracts/teacher-dashboard.md). */
export type TeacherDashboard = {
  timeZone: string;
  /** "YYYY-MM-DD" */
  today: string;
  counts: {
    sessionsToday: number;
    sessionsThisWeek: number;
    recitations: number;
    newReplies: number;
    openMinutes: number;
    students: number;
  };
  /** Today's and the next 6 days' lessons that have not ended, soonest first. */
  sessions: DashboardSession[];
  /** The 3 oldest recitations waiting. */
  recitations: DashboardRecitation[];
  /** The 2 newest parent replies. */
  replies: ParentReply[];
};

type ApiDashboard = Omit<TeacherDashboard, "sessions" | "recitations" | "replies"> & {
  sessions: (Omit<DashboardSession, "child"> & { child: ApiChild | null })[];
  recitations: (Omit<DashboardRecitation, "child" | "reading"> & {
    child: ApiChild | null;
    reading?: Reading | null;
  })[];
  replies: {
    child: ApiChild | null;
    unread: number;
    message: { text: string; voice: unknown; createdAt: string };
  }[];
};

/** The child, when there is one. */
const withChild = (child: ApiChild | null | undefined) => (child ? { child: toChild(child) } : {});

/** Only the fields the dashboard uses. Pure, so it is easy to test. */
export function toDashboard(data: ApiDashboard): TeacherDashboard {
  const { counts } = data;
  return {
    timeZone: data.timeZone,
    today: data.today,
    counts: {
      sessionsToday: counts.sessionsToday,
      sessionsThisWeek: counts.sessionsThisWeek,
      recitations: counts.recitations,
      newReplies: counts.newReplies,
      openMinutes: counts.openMinutes,
      students: counts.students,
    },
    sessions: data.sessions.map(({ kind, id, date, start, end, topic, child }) => ({
      kind,
      id,
      date,
      start,
      end,
      topic,
      ...withChild(child),
    })),
    recitations: data.recitations.map(({ id, source, surah, ayah, reading, createdAt, child }) => ({
      id,
      source,
      surah,
      ayah,
      createdAt,
      ...(reading ? { reading } : {}),
      ...withChild(child),
    })),
    replies: data.replies.map(({ child, unread, message }) => ({
      unread,
      text: message.text,
      hasVoice: Boolean(message.voice),
      createdAt: message.createdAt,
      ...withChild(child),
    })),
  };
}

/** The teacher's home in one request (GET /api/v1/teacher/dashboard). */
export async function getDashboard(token: string): Promise<ApiResult<TeacherDashboard>> {
  const result = await apiRequest<ApiDashboard>(`${BASE}/dashboard`, { token });
  return result.ok ? { ok: true, data: toDashboard(result.data) } : result;
}

/** How many parent messages the teacher has not read (GET /api/v1/teacher/messages). */
export async function unreadReplies(token: string): Promise<ApiResult<number>> {
  const result = await apiRequest<{ unread: number }>(`${BASE}/messages`, { token });
  return result.ok ? { ok: true, data: result.data.unread } : result;
}
