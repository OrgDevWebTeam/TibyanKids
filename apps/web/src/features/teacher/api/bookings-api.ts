import { type ApiResult, apiRequest } from "@/shared/api/client";
import { BASE, type Weekday, type TeacherChild, type ApiChild, toChild } from "./teacher-api";
import type { BiggestGap } from "./students-api";

/** A weekly lesson that is on, as the API sends it. */
type Booking = {
  id: string;
  teacherId: string;
  childId: string;
  weekday: Weekday;
  start: string;
  end: string;
  minutes: number;
  timeZone: string;
  /** What the parent asked for when booking; null leaves the title to the teacher. */
  topic?: string | null;
  /** The titles the teacher set for coming dates. */
  topics?: { date: string; topic: string }[];
  /** The next lesson that will happen, with its title (the teacher's, else the parent's). */
  nextLesson?: {
    /** Names the lesson in the API's addresses. */
    date: string;
    /** The day it is on where the teacher is, when the API says it. */
    day?: string;
    startsAt: string;
    endsAt: string;
    topic: string | null;
  } | null;
  /** What the lesson teaches; null when the parent did not choose (a teacher of both). */
  subject?: Subject | null;
  /** The ayah the child repeated the same mistake on most often, or null. */
  biggestGap?: BiggestGap | null;
  /** The child's levels, for "Teacher sets title". */
  levels?: { quran: number | null; arabic: number | null };
  /** "pending": a parent's request the teacher has not accepted yet (Requests). */
  approval?: "pending" | "accepted";
  /** The title the teacher gave the session when accepting it. */
  title?: string | null;
  /** What the teacher told the parent when accepting it. */
  acceptNote?: string | null;
  /** What the parent wrote for the teacher when booking, or null. */
  parentNote?: string | null;
  /** "YYYY-MM-DD": the first lesson, the date the parent picked; null: from the booking on. */
  startsOn?: string | null;
  /** The parent asked for a time outside the teacher's weekly hours. */
  outsideHours?: boolean;
};

export type Subject = "quran" | "arabic";

/** A weekly lesson with one of the teacher's children. */
export type TeacherBooking = Booking & {
  child?: TeacherChild;
  /** The lesson's Google Meet link ("https://meet.google.com/abc-defg-hij"), or null before one is saved. */
  meetingUrl: string | null;
};

export type ApiBooking = Booking & { child?: ApiChild | null; meetingUrl?: string | null };

export function toBooking(booking: ApiBooking): TeacherBooking {
  const { id, teacherId, childId, weekday, start, end, minutes, timeZone } = booking;
  return {
    id,
    teacherId,
    childId,
    weekday,
    start,
    end,
    minutes,
    timeZone,
    topic: booking.topic ?? null,
    topics: (booking.topics ?? []).map(({ date, topic }) => ({ date, topic })),
    nextLesson: booking.nextLesson
      ? {
          date: booking.nextLesson.date,
          ...(booking.nextLesson.day ? { day: booking.nextLesson.day } : {}),
          startsAt: booking.nextLesson.startsAt,
          endsAt: booking.nextLesson.endsAt,
          topic: booking.nextLesson.topic ?? null,
        }
      : null,
    subject: booking.subject ?? null,
    biggestGap: booking.biggestGap
      ? {
          surah: booking.biggestGap.surah,
          name: booking.biggestGap.name ?? null,
          ayah: booking.biggestGap.ayah,
          count: booking.biggestGap.count,
        }
      : null,
    levels: {
      quran: booking.child?.quranLevel ?? null,
      arabic: booking.child?.arabicLevel ?? null,
    },
    meetingUrl: typeof booking.meetingUrl === "string" ? booking.meetingUrl : null,
    approval: booking.approval === "pending" ? "pending" : "accepted",
    title: booking.title ?? null,
    acceptNote: booking.acceptNote ?? null,
    parentNote: booking.parentNote ?? null,
    startsOn: booking.startsOn ?? null,
    outsideHours: booking.outsideHours === true,
    ...(booking.child ? { child: toChild(booking.child) } : {}),
  };
}

/** The teacher's weekly lessons that are on (GET /api/v1/teacher/bookings). */
export async function listBookings(token: string): Promise<ApiResult<TeacherBooking[]>> {
  const result = await apiRequest<{ bookings: ApiBooking[] }>(`${BASE}/bookings`, { token });
  return result.ok ? { ok: true, data: result.data.bookings.map(toBooking) } : result;
}

/**
 * The teacher cancels one of their weekly lessons (PATCH /api/v1/teacher/bookings/:id/cancel), as
 * when they remove its hour. The API tells the parent. A lesson that is no longer on is not found.
 */
export async function cancelLesson(token: string, bookingId: string): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(
    `${BASE}/bookings/${encodeURIComponent(bookingId)}/cancel`,
    { method: "PATCH", token },
  );
  return result.ok ? { ok: true, data: undefined } : result;
}

/** What the teacher gives when accepting a parent's request. */
export type AcceptRequest = { title: string; url: string; note: string | null };

/** What answering a request came to. */
export type AnswerRequest =
  | { status: "done" }
  /** Another lesson already uses this link: every lesson needs a link of its own. */
  | { status: "link-taken" }
  /** Someone answered it already, or it was cancelled meanwhile. */
  | { status: "gone" }
  | { status: "failed" };

/** Reads the API's answer to accepting or declining a request. Pure, so it is easy to test. */
export function toAnswerResult(result: ApiResult<unknown>): AnswerRequest {
  if (result.ok) return { status: "done" };
  if (result.error.status === 409) return { status: "link-taken" };
  if (result.error.status === 404) return { status: "gone" };
  return { status: "failed" };
}

/**
 * Accepts a parent's request with the session's title and its Google Meet link, and a note for the
 * parent (PATCH /api/v1/teacher/bookings/:id/accept). The parent is told.
 */
export async function acceptRequest(
  token: string,
  bookingId: string,
  answer: AcceptRequest,
): Promise<AnswerRequest> {
  const result = await apiRequest<unknown>(
    `${BASE}/bookings/${encodeURIComponent(bookingId)}/accept`,
    { method: "PATCH", token, body: answer },
  );
  return toAnswerResult(result);
}

/** Declines a parent's request (PATCH /api/v1/teacher/bookings/:id/decline): the time is free again. */
export async function declineRequest(token: string, bookingId: string): Promise<AnswerRequest> {
  const result = await apiRequest<unknown>(
    `${BASE}/bookings/${encodeURIComponent(bookingId)}/decline`,
    { method: "PATCH", token },
  );
  return toAnswerResult(result);
}

/** What saving a lesson's Google Meet link came to. */
export type SaveMeetingLink =
  | { status: "saved"; meetingUrl: string | null }
  /** Another lesson already uses this link: every lesson needs a link of its own. */
  | { status: "taken" }
  | { status: "failed" };

/** Reads the API's answer to saving a Meet link. Pure, so it is easy to test. */
export function toMeetingLinkResult(
  result: ApiResult<{ booking?: { meetingUrl?: string | null } }>,
): SaveMeetingLink {
  if (result.ok) {
    const url = result.data.booking?.meetingUrl;
    return { status: "saved", meetingUrl: typeof url === "string" ? url : null };
  }
  return result.error.status === 409 ? { status: "taken" } : { status: "failed" };
}

/**
 * Saves the Google Meet link of one of the teacher's weekly lessons
 * (PUT /api/v1/teacher/bookings/:id/meeting-link). The child and the parent see it from then on.
 */
export async function saveMeetingLink(
  token: string,
  bookingId: string,
  url: string,
): Promise<SaveMeetingLink> {
  const result = await apiRequest<{ booking?: { meetingUrl?: string | null } }>(
    `${BASE}/bookings/${encodeURIComponent(bookingId)}/meeting-link`,
    { method: "PUT", token, body: { url } },
  );
  return toMeetingLinkResult(result);
}
