import { type ApiResult, apiRequest } from "@/lib/api/client";

// Weekly lessons with a teacher (BE-08, FE-09): a parent books a lesson for their child with one of
// the child's teachers, on the same weekday and time every week, until it is cancelled. Times are
// "HH:MM" in the family time zone that the API sends with them (`timeZone`). Only the fields the
// screens use.

/** 0 = Sunday ... 6 = Saturday, as the API counts. */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

/** A weekly time: the weekday and the start, "HH:MM". */
export type WeeklySlot = { weekday: Weekday; start: string };

/** When a teacher teaches each week: from `start` to `end` ("24:00" is the end of the day). */
export type TeachingWindow = { weekday: Weekday; start: string; end: string };

/** One of the child's teachers, with their weekly hours and the times already taken. */
export type Teacher = {
  id: string;
  /** Missing when the teacher's account has no name. */
  name?: string;
  timeZone: string;
  windows: TeachingWindow[];
  /** Times booked by any family. They say nothing about who booked them. */
  taken: WeeklySlot[];
};

/** A child's teachers, and how long every lesson lasts. */
export type ChildTeachers = { bookingMinutes: number; teachers: Teacher[] };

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
  /**
   * Whether the teacher has saved the lesson's Google Meet link; the link itself comes from
   * `openRoom`. The family's lessons always say; the teacher's pages do not use it.
   */
  hasMeetingLink?: boolean;
};

/** A lesson's Google Meet room, given only from 15 minutes before it until it ends. */
export type Room = { url: string; opensAt: string; startsAt: string; closesAt: string };

type ApiTeacher = Omit<Teacher, "name"> & { name: string | null };

const childPath = (childId: string) => `/api/v1/children/${encodeURIComponent(childId)}`;

function toTeacher({ name, ...teacher }: ApiTeacher): Teacher {
  return name ? { ...teacher, name } : teacher;
}

function toBooking(booking: Booking): Booking {
  const { id, teacherId, childId, weekday, start, end, minutes, timeZone } = booking;
  const hasMeetingLink = booking.hasMeetingLink === true;
  return { id, teacherId, childId, weekday, start, end, minutes, timeZone, hasMeetingLink };
}

// The only links Join opens: a Google Meet meeting, as the API accepts them from the teacher.
const MEET_LINK = /^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/;

/** The child's teachers and their weekly hours (GET /api/v1/children/:id/teachers). */
export async function listTeachers(
  token: string,
  childId: string,
): Promise<ApiResult<ChildTeachers>> {
  const result = await apiRequest<{ bookingMinutes: number; teachers: ApiTeacher[] }>(
    `${childPath(childId)}/teachers`,
    { token },
  );
  return result.ok
    ? {
        ok: true,
        data: {
          bookingMinutes: result.data.bookingMinutes,
          teachers: result.data.teachers.map(toTeacher),
        },
      }
    : result;
}

/** The child's weekly lessons that are on (GET /api/v1/children/:id/bookings). */
export async function listBookings(token: string, childId: string): Promise<ApiResult<Booking[]>> {
  const result = await apiRequest<{ bookings: Booking[] }>(`${childPath(childId)}/bookings`, {
    token,
  });
  return result.ok ? { ok: true, data: result.data.bookings.map(toBooking) } : result;
}

/**
 * Books a weekly lesson (POST /api/v1/children/:id/bookings). The API answers 409 when the time is
 * taken or the teacher no longer teaches then, and 404 when the teacher is no longer the child's.
 */
export async function createBooking(
  token: string,
  childId: string,
  slot: WeeklySlot & { teacherId: string },
): Promise<ApiResult<Booking>> {
  const result = await apiRequest<{ booking: Booking }>(`${childPath(childId)}/bookings`, {
    method: "POST",
    token,
    body: { teacherId: slot.teacherId, weekday: slot.weekday, start: slot.start },
  });
  return result.ok ? { ok: true, data: toBooking(result.data.booking) } : result;
}

/** Cancels a weekly lesson (PATCH /api/v1/children/:id/bookings/:bookingId/cancel). */
export async function cancelBooking(
  token: string,
  childId: string,
  bookingId: string,
): Promise<ApiResult<Booking>> {
  const result = await apiRequest<{ booking: Booking }>(
    `${childPath(childId)}/bookings/${encodeURIComponent(bookingId)}/cancel`,
    { method: "PATCH", token },
  );
  return result.ok ? { ok: true, data: toBooking(result.data.booking) } : result;
}

/**
 * The lesson's Google Meet room (POST /api/v1/children/:id/bookings/:bookingId/room), for Join. The
 * API answers 409 `room_closed` before the 15 minutes and `no_link` while the teacher has saved
 * none, and writes the join down. A link that is not a Google Meet one is refused here as well.
 */
export async function openRoom(
  token: string,
  childId: string,
  bookingId: string,
): Promise<ApiResult<Room>> {
  const result = await apiRequest<{ room: Room }>(
    `${childPath(childId)}/bookings/${encodeURIComponent(bookingId)}/room`,
    { method: "POST", token },
  );
  if (!result.ok) return result;
  const { url, opensAt, startsAt, closesAt } = result.data.room;
  if (!MEET_LINK.test(url)) return { ok: false, error: { kind: "server" } };
  return { ok: true, data: { url, opensAt, startsAt, closesAt } };
}
