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

  for (const answer of answers) {
    for (const result of [answer.teachers, answer.bookings]) {
      if (!result.ok && result.error.kind !== "forbidden" && result.error.kind !== "not-found") {
        return undefined;
      }
    }
    if (answer.teachers.ok) {
      bookingMinutes ??= answer.teachers.data.bookingMinutes;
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

/** The lessons by the next date they fall on, soonest first. */
export function upcomingFirst(bookings: Booking[], now: Date): UpcomingLesson[] {
  return bookings
    .map((booking) => {
      const zoned = zonedNow(now, booking.timeZone);
      const day = nextLessonDay(booking, zoned);
      const until = minutesUntil(
        { day, weekday: booking.weekday, start: toMinute(booking.start) },
        zoned,
      );
      return { booking, day, until };
    })
    .sort((a, b) => a.until - b.until);
}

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
