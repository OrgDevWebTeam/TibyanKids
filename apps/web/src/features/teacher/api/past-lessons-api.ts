import { type ApiResult, apiRequest } from "@/shared/api/client";
import { BASE, type TeacherChild, type ApiChild, toChild } from "./teacher-api";
import type { Subject } from "./bookings-api";

/** A lesson the teacher already had: its day ("YYYY-MM-DD"), its hours and its child. */
export type PastLesson = {
  bookingId: string;
  /** Names the lesson in the API's addresses. */
  date: string;
  /** The day it was on where the teacher is, when the API says it. */
  day?: string;
  start: string;
  end: string;
  /** The lesson's title, or null. */
  topic: string | null;
  /** What the lesson teaches, or null. */
  subject: Subject | null;
  /** The teacher's note to the parent about this lesson, also a draft, or null (No note yet). */
  note: LessonNote | null;
  /** The parent replied and the teacher has not read it yet (New reply). */
  newReply: boolean;
  /** The video the teacher uploaded of this lesson, which only the parent can watch, or null. */
  recording: SessionRecording | null;
  child?: TeacherChild;
};

/** The video the teacher uploaded of a lesson (the same as SessionRecording of recording-api). */
export type SessionRecording = {
  bytes: number;
  contentType: string;
  uploadedAt: string;
  /** When the platform deletes it. */
  expiresAt: string;
  submitted: boolean;
};

/**
 * A teacher's note to the parent about one lesson (SessionNote, Osama's #216), with the parent's one
 * reply and when the teacher read it.
 */
export type LessonNote = {
  id: string;
  text: string;
  createdAt: string;
  /** False while it is the teacher's draft: they can edit it, and the parent does not see it. */
  submitted: boolean;
  reply: { text: string; createdAt: string } | null;
  replyReadAt: string | null;
};

export type ApiLessonNote = {
  id: string;
  text?: string | null;
  createdAt: string;
  submitted?: boolean;
  reply?: { text?: string | null; createdAt: string } | null;
  replyReadAt?: string | null;
};

export const toLessonNote = (note: ApiLessonNote): LessonNote => ({
  id: note.id,
  text: typeof note.text === "string" ? note.text : "",
  createdAt: note.createdAt,
  submitted: note.submitted !== false,
  reply: note.reply
    ? {
        text: typeof note.reply.text === "string" ? note.reply.text : "",
        createdAt: note.reply.createdAt,
      }
    : null,
  replyReadAt: note.replyReadAt ?? null,
});

/** "New reply": the parent replied and the teacher has not read it. */
export const hasNewReply = (note: LessonNote | null): boolean =>
  Boolean(note?.reply) && note?.replyReadAt === null;

type ApiPastLesson = Omit<
  PastLesson,
  "child" | "topic" | "subject" | "note" | "newReply" | "recording"
> & {
  recording?: SessionRecording | null;
  topic?: string | null;
  subject?: Subject | null;
  note?: ApiLessonNote | null;
  child?: ApiChild | null;
};

/** Only the fields the Past screens show: who joined (`joined`) has no place in the design. */
export function toPastLesson(api: ApiPastLesson): PastLesson {
  const { bookingId, date, start, end, child } = api;
  const note = api.note ? toLessonNote(api.note) : null;
  const lesson = {
    bookingId,
    date,
    ...(api.day ? { day: api.day } : {}),
    start,
    end,
    topic: api.topic ?? null,
    subject: api.subject ?? null,
    note,
    newReply: hasNewReply(note),
    recording: api.recording ?? null,
  };
  return child ? { ...lesson, child: toChild(child) } : lesson;
}

/**
 * The teacher's lessons of the last 28 days that are over, newest first (GET
 * /api/v1/teacher/lessons/past). The API works them out from the weekly bookings.
 */
export async function listPastLessons(token: string): Promise<ApiResult<PastLesson[]>> {
  const result = await apiRequest<{ lessons: ApiPastLesson[] }>(`${BASE}/lessons/past`, {
    token,
  });
  return result.ok ? { ok: true, data: result.data.lessons.map(toPastLesson) } : result;
}
