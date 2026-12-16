import { type ApiResult } from "@/lib/api/client";
import { type Booking, type ChildTeachers, type Teacher, type WeeklySlot } from "./sessions-api";
import {
  type CalendarDay,
  minutesUntil,
  nextLessonDay,
  soonestFree,
  toMinute,
  zonedNow,
} from "./weekly-time";

// The Sessions pages are the family's, not one child's (Figma "Parent Dashboard", section 14):
// they list every child's weekly lessons, and every teacher any child has. The API answers per
// child, so the answers are put together here.

/** A teacher and the children of the family they teach. */
export type FamilyTeacher = Teacher & { childIds: string[] };

export type FamilySessions = {
  /** How long every lesson lasts, in minutes. */
  bookingMinutes: number;
  teachers: FamilyTeacher[];
  bookings: Booking[];
  /** The time zone to show instants in; missing when no child has a teacher. */
  familyTimeZone?: string;
};

/** One child's two answers. */
export type ChildAnswers = {
  childId: string;
  teachers: ApiResult<ChildTeachers>;
  bookings: ApiResult<Booking[]>;
};

/** The lesson length the API uses when no child has a teacher to say it. */
const DEFAULT_MINUTES = 30;

/**
 * Puts the children's answers together, or says why it cannot. A child the API refuses (403: no
 * active consent) or no longer finds (404) simply has no teachers or lessons; any other failure
 * fails the page, so it never shows a part of the family as the whole.
 */
export function mergeFamily(answers: ChildAnswers[]): FamilySessions | undefined {
  const teachers = new Map<string, FamilyTeacher>();
  const bookings: Booking[] = [];
  let bookingMinutes: number | undefined;
  let familyTimeZone: string | undefined;

  for (const answer of answers) {
    for (const result of [answer.teachers, answer.bookings]) {
      if (!result.ok && result.error.kind !== "forbidden" && result.error.kind !== "not-found") {
        return undefined;
      }
    }
    if (answer.teachers.ok) {
      bookingMinutes ??= answer.teachers.data.bookingMinutes;
      familyTimeZone ??= answer.teachers.data.familyTimeZone;
      for (const teacher of answer.teachers.data.teachers) {
        const known = teachers.get(teacher.id);
        if (known) known.childIds.push(answer.childId);
        else teachers.set(teacher.id, { ...teacher, childIds: [answer.childId] });
      }
    }
    if (answer.bookings.ok) bookings.push(...answer.bookings.data);
  }

  return {
    bookingMinutes: bookingMinutes ?? DEFAULT_MINUTES,
    teachers: [...teachers.values()],
    bookings,
    ...(familyTimeZone ? { familyTimeZone } : {}),
  };
}

/** A lesson with the next day it falls on, in its own time zone, and the minutes until then. */
export type UpcomingLesson = { booking: Booking; day: CalendarDay; until: number };

/**
 * Parents may cancel a lesson until 24 hours before it starts (Figma "Parent Dashboard", 14 ·
 * Sessions: "Free cancellation up to 24 hours before", and Cancel disabled within 24 h).
 */
export const CANCEL_CLOSES_MINUTES = 24 * 60;

/** Whether the lesson can still be cancelled. */
export const canCancel = (lesson: Pick<UpcomingLesson, "until">) =>
  lesson.until >= CANCEL_CLOSES_MINUTES;

/**
 * Join opens the lesson's Google Meet link from 15 minutes before it starts (Figma "Parent
 * Dashboard", 14 · Sessions, How joining works; the API's `OPENS_EARLY_MINUTES`).
 */
export const JOIN_OPENS_MINUTES = 15;

/**
 * Whether Join can open the lesson now: the teacher has saved its link, and it starts in 15 minutes
 * or less. Its next day is today only until it ends, so a lesson under way can be joined too.
 */
export const canJoin = (lesson: Pick<UpcomingLesson, "booking" | "until">) =>
  lesson.booking.hasMeetingLink === true && lesson.until <= JOIN_OPENS_MINUTES;

/** "2026-12-16" → its calendar day. */
function dayOfDate(date: string): CalendarDay | undefined {
  const [year, month, day] = date.split("-").map(Number);
  return year && month && day ? { year, month, day } : undefined;
}

const MINUTE_MS = 60_000;

/** The minutes from `now` until `instant`, rounded down: under 0 once it has started. */
export const minutesTo = (instant: string, now: Date) =>
  Math.floor((Date.parse(instant) - now.getTime()) / MINUTE_MS);

/**
 * When the lesson falls next. The API's `nextLesson` is used when there is one, so a lesson
 * cancelled for one date shows the date after it (docs/contracts/lessons.md); without it, the
 * next day is worked out from the weekday and the hour.
 */
function nextOf(booking: Booking, now: Date): Omit<UpcomingLesson, "booking"> {
  const next = booking.nextLesson;
  const day = next && dayOfDate(next.date);
  if (next && day) return { day, until: minutesTo(next.startsAt, now) };
  const zoned = zonedNow(now, booking.timeZone);
  const computed = nextLessonDay(booking, zoned);
  const start = toMinute(booking.start);
  return {
    day: computed,
    until: minutesUntil({ day: computed, weekday: booking.weekday, start }, zoned),
  };
}

/** The lessons by the next date they fall on, soonest first. */
export function upcomingFirst(bookings: Booking[], now: Date): UpcomingLesson[] {
  return bookings
    .map((booking) => ({ booking, ...nextOf(booking, now) }))
    .sort((a, b) => a.until - b.until);
}

/**
 * The moment Cancel closes for each lesson (24 hours before it starts), the soonest still to come,
 * so the page can look again right then (Dev note · Cancel session availability).
 */
export function nextCancelClose(bookings: Booking[], now: Date): Date | undefined {
  const closes = bookings
    .map((booking) => booking.nextLesson?.startsAt)
    .filter((startsAt): startsAt is string => Boolean(startsAt))
    .map((startsAt) => Date.parse(startsAt) - CANCEL_CLOSES_MINUTES * MINUTE_MS)
    .filter((close) => close > now.getTime())
    .sort((a, b) => a - b);
  return closes[0] === undefined ? undefined : new Date(closes[0]);
}

/** The lesson's topic: the teacher's for that date, else the parent's; null leaves it to them. */
export const topicOf = (booking: Booking) => booking.nextLesson?.topic ?? booking.topic ?? null;

/** The teachers by their soonest free time; those with none come last, by name. */
export function soonestFirst(
  teachers: FamilyTeacher[],
  minutes: number,
  now: Date,
): FamilyTeacher[] {
  const until = (teacher: FamilyTeacher) => {
    const zoned = zonedNow(now, teacher.timeZone);
    const slot = soonestFree(teacher, minutes, zoned);
    return slot ? minutesUntil(slot, zoned) : Number.POSITIVE_INFINITY;
  };
  return [...teachers].sort(
    (a, b) => until(a) - until(b) || (a.name ?? "").localeCompare(b.name ?? ""),
  );
}

/** The family's sessions after a booking: the new lesson, and its time taken for the teacher. */
export function withBooking(family: FamilySessions, booking: Booking): FamilySessions {
  const taken: WeeklySlot = { weekday: booking.weekday, start: booking.start };
  return {
    ...family,
    bookings: [...family.bookings, booking],
    teachers: family.teachers.map((teacher) =>
      teacher.id === booking.teacherId ? { ...teacher, taken: [...teacher.taken, taken] } : teacher,
    ),
  };
}

/** The family's sessions after one lesson is cancelled: the weekly lesson, with its next lesson. */
export function withLesson(family: FamilySessions, booking: Booking): FamilySessions {
  return {
    ...family,
    bookings: family.bookings.map((item) => (item.id === booking.id ? booking : item)),
  };
}

/** The family's sessions after a cancellation: the lesson gone, and its time free again. */
export function withoutBooking(family: FamilySessions, booking: Booking): FamilySessions {
  return {
    ...family,
    bookings: family.bookings.filter((item) => item.id !== booking.id),
    teachers: family.teachers.map((teacher) =>
      teacher.id === booking.teacherId
        ? {
            ...teacher,
            taken: teacher.taken.filter(
              (slot) => !(slot.weekday === booking.weekday && slot.start === booking.start),
            ),
          }
        : teacher,
    ),
  };
}
