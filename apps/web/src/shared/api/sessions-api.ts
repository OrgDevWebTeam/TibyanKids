import { type ApiResult, apiRequest } from "./client";
import type { AgeBand, Honorific, Subject } from "./teacher-profile";

// Weekly lessons with a teacher (BE-08, FE-09): a parent books a lesson for their child with one of
// the child's teachers, on the same weekday and time every week, until it is cancelled. Times are
// "HH:MM" in the teacher's time zone (`timeZone`); a family is shown the instants instead, in its own
// (docs/contracts/lessons.md). Only the fields the screens use.

/** 0 = Sunday ... 6 = Saturday, as the API counts. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A weekly time: the weekday and the start, "HH:MM". */
export type WeeklySlot = { weekday: Weekday; start: string };

/** When a teacher teaches each week: from `start` to `end` ("24:00" is the end of the day). */
export type TeachingWindow = { weekday: Weekday; start: string; end: string };

/**
 * A weekly time the child can still book, in the teacher's time zone, with the next date it falls on
 * and that start as an instant.
 */
export type FreeSlot = WeeklySlot & { date: string; startsAt: string };

/** One of the child's teachers, with the times this child can still book. */
export type Teacher = {
  id: string;
  /** Missing when the teacher's account has no name. */
  name?: string;
  timeZone: string;
  /** Soonest first. Without the child's own lessons with other teachers. */
  freeSlots: FreeSlot[];
  /** Times inside the teacher's hours that are taken (a lesson or a group session), shown as busy. */
  busySlots: FreeSlot[];
  /** ISO 3166-1 two-letter code; null until the teacher saves a profile, like the years. */
  nationality: string | null;
  yearsOfExperience: number | null;
  honorific?: Honorific | null;
  /** Where the teacher lives, or "". */
  city?: string;
  /** The ages they teach, youngest first; empty until the teacher chooses them. */
  ageBands?: AgeBand[];
  /** Empty until the teacher saves a profile. */
  subjects: Subject[];
};

/** A child's teachers, and how long every lesson lasts. */
export type ChildTeachers = {
  bookingMinutes: number;
  teachers: Teacher[];
  /** The time zone the family's instants are shown in. */
  familyTimeZone?: string;
};

/** The next lesson of a weekly lesson. `startsAt` and `endsAt` are instants. */
export type NextLesson = { date: string; startsAt: string; endsAt: string; topic: string | null };

/** The longest topic the API takes. */
export const TOPIC_MAX_LENGTH = 100;

/** A weekly lesson that is still on. */
export type Booking = {
  id: string;
  teacherId: string;
  childId: string;
  weekday: Weekday;
  start: string;
  end: string;
  minutes: number;
  timeZone: string;
  /** Missing when the teacher's account has no name. The family's lessons only. */
  teacherName?: string;
  /**
   * Whether the teacher has saved the lesson's Google Meet link; the link itself comes from
   * `openRoom`. The family's lessons always say; the teacher's pages do not use it.
   */
  hasMeetingLink?: boolean;
  /** What the parent asked for when booking; null leaves it to the teacher. The family's only. */
  topic?: string | null;
  /** What the lesson teaches; null when the teacher has both and none was chosen. The family's. */
  subject?: Subject | null;
  /**
   * The next lesson that will happen (docs/contracts/lessons.md): its date in the teacher's time
   * zone, as the cancel route takes it, its start and end, and its topic (the teacher's for that
   * date, else the parent's, else null). Null once the weekly lesson has ended. The family's only.
   */
  nextLesson?: NextLesson | null;
  /**
   * "pending": the parent asked for it and the teacher has not accepted it yet. It holds the time,
   * but has no lessons (no Join) until then. Missing on older answers: accepted.
   */
  approval?: "pending" | "accepted";
  /** The title the teacher gave the session when accepting it, or null. */
  title?: string | null;
  /** What the teacher told the parent when accepting it, or null. */
  acceptNote?: string | null;
  /** What the parent wrote for the teacher when booking, or null. */
  parentNote?: string | null;
  /** "YYYY-MM-DD": the first lesson, the date the parent picked; null: from the booking on. */
  startsOn?: string | null;
  /** The parent asked for a time outside the teacher's weekly hours. */
  outsideHours?: boolean;
  /** The coming dates ("YYYY-MM-DD") the family's plan has no session for: no lesson then. */
  notInPlan?: string[];
};

/** A lesson's Google Meet room, given only from 15 minutes before it until it ends. */
export type Room = { url: string; opensAt: string; startsAt: string; closesAt: string };

type TeacherDetails = "freeSlots" | "busySlots" | "nationality" | "yearsOfExperience" | "subjects";

type ApiTeacher = Omit<Teacher, "name" | TeacherDetails> & { name: string | null } & Partial<
    Pick<Teacher, TeacherDetails>
  >;

export const childPath = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}`;

function toTeacher({ name, ...teacher }: ApiTeacher): Teacher {
  return {
    ...teacher,
    ...(name ? { name } : {}),
    freeSlots: teacher.freeSlots ?? [],
    busySlots: teacher.busySlots ?? [],
    nationality: teacher.nationality ?? null,
    yearsOfExperience: teacher.yearsOfExperience ?? null,
    subjects: teacher.subjects ?? [],
  };
}

export const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : null);

function toNextLesson(value: unknown): NextLesson | null {
  if (!value || typeof value !== "object") return null;
  const { date, startsAt, endsAt, topic } = value as Record<string, unknown>;
  if (typeof date !== "string" || typeof startsAt !== "string" || typeof endsAt !== "string") {
    return null;
  }
  return { date, startsAt, endsAt, topic: text(topic) };
}

type ApiBooking = Booking & { teacher?: { name: string | null } | null };

function toBooking(booking: ApiBooking): Booking {
  const { id, teacherId, childId, weekday, start, end, minutes, timeZone, teacher } = booking;
  const hasMeetingLink = booking.hasMeetingLink === true;
  return {
    id,
    teacherId,
    childId,
    weekday,
    start,
    end,
    minutes,
    timeZone,
    ...(teacher?.name ? { teacherName: teacher.name } : {}),
    hasMeetingLink,
    topic: text(booking.topic),
    subject: booking.subject ?? null,
    nextLesson: toNextLesson(booking.nextLesson),
    approval: booking.approval === "pending" ? "pending" : "accepted",
    title: text(booking.title),
    acceptNote: text(booking.acceptNote),
    parentNote: text(booking.parentNote),
    startsOn: booking.startsOn ?? null,
    outsideHours: booking.outsideHours === true,
    ...(booking.notInPlan?.length ? { notInPlan: booking.notInPlan } : {}),
  };
}

// The only links Join opens: a Google Meet meeting, as the API accepts them from the teacher.
const MEET_LINK = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

/** The child's teachers and their free times (GET /api/v1/children/:id/teachers). */
export const listTeachers = (token: string, childId: string) =>
  readTeachers(token, `${childPath(childId)}/teachers`);

/** Every teacher and their free times, before there is a child (GET /api/v1/families/me/teachers). */
export const listAllTeachers = (token: string) =>
  readTeachers(token, "/api/v1/families/me/teachers");

async function readTeachers(token: string, path: string): Promise<ApiResult<ChildTeachers>> {
  const result = await apiRequest<{
    bookingMinutes: number;
    teachers: ApiTeacher[];
    familyTimeZone?: string;
  }>(path, { token });
  return result.ok
    ? {
        ok: true,
        data: {
          bookingMinutes: result.data.bookingMinutes,
          teachers: result.data.teachers.map(toTeacher),
          ...(result.data.familyTimeZone ? { familyTimeZone: result.data.familyTimeZone } : {}),
        },
      }
    : result;
}

/**
 * For each subject: the child's own teachers of it, first one first, and which of them reviews the
 * recitations or the Arabic reading.
 */
export type ReviewTeachers = Record<
  Subject,
  {
    /** Null: no teacher of it yet, so any one who is free reviews. */
    reviewTeacherId: string | null;
    teachers: { id: string; name: string | null }[];
  }
>;

/** Who reviews the child's recitations (GET /api/v1/children/:id/review-teacher). */
export async function getReviewTeachers(
  token: string,
  childId: string,
): Promise<ApiResult<ReviewTeachers>> {
  const result = await apiRequest<{ subjects: ReviewTeachers }>(
    `${childPath(childId)}/review-teacher`,
    { token },
  );
  return result.ok ? { ok: true, data: result.data.subjects } : result;
}

/** The parent chooses another of the child's teachers; what waits for a review moves too. */
export async function saveReviewTeacher(
  token: string,
  childId: string,
  subject: Subject,
  teacherId: string,
): Promise<ApiResult<ReviewTeachers>> {
  const result = await apiRequest<{ subjects: ReviewTeachers }>(
    `${childPath(childId)}/review-teacher`,
    { method: "PUT", token, body: { subject, teacherId } },
  );
  return result.ok ? { ok: true, data: result.data.subjects } : result;
}

/** The child's weekly lessons that are on (GET /api/v1/children/:id/bookings). */
export async function listBookings(token: string, childId: string): Promise<ApiResult<Booking[]>> {
  const result = await apiRequest<{ bookings: ApiBooking[] }>(`${childPath(childId)}/bookings`, {
    token,
  });
  return result.ok ? { ok: true, data: result.data.bookings.map(toBooking) } : result;
}

/**
 * What a parent books: the teacher, the weekly time, and the subject and the topic (null: the
 * teacher decides).
 */
export type NewBooking = WeeklySlot & {
  teacherId: string;
  /** The teacher's zone the time was read in: the API refuses it when they have moved since. */
  timeZone?: string;
  /** "YYYY-MM-DD": the first lesson, the date the parent picked. Left out: the next one. */
  startsOn?: string;
  subject: Subject | null;
  topic: string | null;
  /** For the teacher, about the child or the lesson. */
  parentNote?: string;
};

/** The longest note to the teacher the API takes. */
export const PARENT_NOTE_MAX_LENGTH = 500;

/**
 * Books a weekly lesson (POST /api/v1/children/:id/bookings). The API answers 409 when the time is
 * taken or the teacher no longer teaches then, and 404 when the teacher is no longer the child's.
 * The topic is for every week and cannot be changed afterwards; blank sends null. The subject has
 * to be one the teacher gives (409 otherwise), so it is left out when there is none.
 */
export async function createBooking(
  token: string,
  childId: string,
  slot: NewBooking,
): Promise<ApiResult<Booking>> {
  const topic = slot.topic?.trim() ? slot.topic.trim().slice(0, TOPIC_MAX_LENGTH) : null;
  const result = await apiRequest<{ booking: ApiBooking }>(`${childPath(childId)}/bookings`, {
    method: "POST",
    token,
    body: {
      teacherId: slot.teacherId,
      weekday: slot.weekday,
      start: slot.start,
      ...(slot.timeZone ? { timeZone: slot.timeZone } : {}),
      ...(slot.startsOn ? { startsOn: slot.startsOn } : {}),
      ...(slot.subject ? { subject: slot.subject } : {}),
      topic,
      ...(slot.parentNote?.trim() ? { parentNote: slot.parentNote.trim() } : {}),
    },
  });
  return result.ok ? { ok: true, data: toBooking(result.data.booking) } : result;
}

/**
 * Cancels a session for good (PATCH /api/v1/children/:id/bookings/:bookingId/cancel): the weekly
 * lesson ends, or a request the teacher has not accepted is withdrawn. The teacher and the parent
 * are both told. Until 15 minutes before the next lesson (409 `too_late` after); a request any time.
 */
export async function cancelBooking(
  token: string,
  childId: string,
  bookingId: string,
): Promise<ApiResult<void>> {
  const result = await apiRequest<unknown>(
    `${childPath(childId)}/bookings/${encodeURIComponent(bookingId)}/cancel`,
    { method: "PATCH", token },
  );
  return result.ok ? { ok: true, data: undefined } : result;
}

/**
 * One weekly lesson that is on, from the child's list, and the family's time zone to show its
 * instants in; "not-found" when it has ended.
 */
export async function readLesson(
  token: string,
  childId: string,
  bookingId: string,
): Promise<ApiResult<{ booking: Booking; familyTimeZone: string }>> {
  const result = await apiRequest<{ bookings: ApiBooking[]; familyTimeZone?: string }>(
    `${childPath(childId)}/bookings`,
    { token },
  );
  if (!result.ok) return result;
  const found = result.data.bookings.find((booking) => booking.id === bookingId);
  if (!found) return { ok: false, error: { kind: "not-found" } };
  const booking = toBooking(found);
  return {
    ok: true,
    data: { booking, familyTimeZone: result.data.familyTimeZone ?? booking.timeZone },
  };
}

/**
 * The lesson's Google Meet room (POST /api/v1/children/:id/bookings/:bookingId/room), for Join. The
 * API answers 409 `room_closed` before the 15 minutes and `no_link` while the teacher has saved
 * none, and writes the join down. A link that is not a Google Meet one is refused here as well.
 */
export const openRoom = (
  token: string,
  childId: string,
  bookingId: string,
): Promise<ApiResult<Room>> =>
  openRoomAt(token, `${childPath(childId)}/bookings/${encodeURIComponent(bookingId)}/room`);

/** Asks one of the API's room routes for its link. */
export async function openRoomAt(token: string, path: string): Promise<ApiResult<Room>> {
  const result = await apiRequest<{ room: Room }>(path, { method: "POST", token });
  if (!result.ok) return result;
  const { url, opensAt, startsAt, closesAt } = result.data.room;
  if (!MEET_LINK.test(url)) return { ok: false, error: { kind: "server" } };
  return { ok: true, data: { url, opensAt, startsAt, closesAt } };
}
