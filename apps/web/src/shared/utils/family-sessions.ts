import { type ApiResult } from "@/shared/api/client";
import {
  type Booking,
  type ChildTeachers,
  type FreeSlot,
  type Teacher,
} from "@/shared/api/sessions-api";
import {
  type CalendarDay,
  minutesUntil,
  nextLessonDay,
  soonestFree,
  toClock,
  toMinute,
  zonedNow,
} from "./weekly-time";

// The Sessions pages are the family's, not one child's (Figma "Parent Dashboard", section 14):
// they list every child's weekly lessons, and every teacher any child has. The API answers per
// child, so the answers are put together here.

/** A teacher and the children of the family they teach. `freeSlots` are one child's (`forChild`). */
export type FamilyTeacher = Teacher & {
  childIds: string[];
  familyTimeZone: string;
  /** What each child can book: a child's own lessons are not free, so it differs. */
  childSlots: Record<string, FreeSlot[]>;
  /** The busy times each child sees: their own lessons with other teachers are busy too. */
  childBusy: Record<string, FreeSlot[]>;
};

/** The teacher with the free times of one of the children they teach. With no child: their own. */
export const forChild = (teacher: FamilyTeacher, childId: string | undefined): FamilyTeacher =>
  teacher.childIds.length === 0
    ? teacher
    : {
        ...teacher,
        freeSlots: (childId && teacher.childSlots[childId]) || [],
        busySlots: (childId && teacher.childBusy[childId]) || [],
      };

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
        if (known) {
          known.childIds.push(answer.childId);
          known.childSlots[answer.childId] = teacher.freeSlots;
          known.childBusy[answer.childId] = teacher.busySlots;
        } else {
          teachers.set(teacher.id, {
            ...teacher,
            childIds: [answer.childId],
            familyTimeZone: answer.teachers.data.familyTimeZone ?? teacher.timeZone,
            childSlots: { [answer.childId]: teacher.freeSlots },
            childBusy: { [answer.childId]: teacher.busySlots },
          });
        }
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

/** Every teacher, for a family with no child yet to look at: there is nobody to book for. */
export const withoutChildren = (all: ChildTeachers): FamilySessions => ({
  bookingMinutes: all.bookingMinutes,
  teachers: all.teachers.map((teacher) => ({
    ...teacher,
    childIds: [],
    familyTimeZone: all.familyTimeZone ?? teacher.timeZone,
    childSlots: {},
    childBusy: {},
  })),
  bookings: [],
  ...(all.familyTimeZone ? { familyTimeZone: all.familyTimeZone } : {}),
});

/**
 * A lesson with the next day it falls on and its hours ("HH:MM"), as the family reads them, and the
 * minutes until then.
 */
export type UpcomingLesson = {
  booking: Booking;
  day: CalendarDay;
  start: string;
  end: string;
  until: number;
};

/**
 * The parent and the teacher may cancel a session anytime until 15 minutes before it starts (the
 * API's `CANCEL_CLOSES_MINUTES`); then Cancel is disabled.
 */
export const CANCEL_CLOSES_MINUTES = 15;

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

const MINUTE_MS = 60_000;

/** The minutes from `now` until `instant`, rounded down: under 0 once it has started. */
export const minutesTo = (instant: string, now: Date) =>
  Math.floor((Date.parse(instant) - now.getTime()) / MINUTE_MS);

/**
 * When the lesson falls next. The API's `nextLesson` is used when there is one, so a lesson
 * cancelled for one date shows the date after it (docs/contracts/lessons.md), in the family's time
 * zone; without it, the next day is worked out from the weekday and the hour, in the teacher's.
 */
function nextOf(
  booking: Booking,
  now: Date,
  familyTimeZone: string,
): Omit<UpcomingLesson, "booking"> {
  const next = booking.nextLesson;
  if (next) {
    const start = zonedNow(new Date(next.startsAt), familyTimeZone);
    const end = zonedNow(new Date(next.endsAt), familyTimeZone);
    return {
      day: start.today,
      start: toClock(start.minute),
      end: toClock(end.minute),
      until: minutesTo(next.startsAt, now),
    };
  }
  const zoned = zonedNow(now, booking.timeZone);
  const computed = nextLessonDay(booking, zoned);
  const start = toMinute(booking.start);
  return {
    day: computed,
    start: booking.start,
    end: booking.end,
    until: minutesUntil({ day: computed, weekday: booking.weekday, start }, zoned),
  };
}

/**
 * The lessons by the next date they fall on, soonest first. Without the family's time zone (no child
 * has a teacher any more) each is shown in its own.
 */
export function upcomingFirst(
  bookings: Booking[],
  now: Date,
  familyTimeZone?: string,
): UpcomingLesson[] {
  return bookings
    .map((booking) => ({ booking, ...nextOf(booking, now, familyTimeZone ?? booking.timeZone) }))
    .sort((a, b) => a.until - b.until);
}

/** The last moment a session can be cancelled, in milliseconds. */
export const cancelClosesAt = (startsAt: string) =>
  Date.parse(startsAt) - CANCEL_CLOSES_MINUTES * MINUTE_MS;

/**
 * The moment Cancel closes for each lesson (15 minutes before it starts), the soonest still to come,
 * so the page can look again right then (Dev note · Cancel session availability).
 */
export function nextCancelClose(bookings: Booking[], now: Date): Date | undefined {
  const closes = bookings
    .map((booking) => booking.nextLesson?.startsAt)
    .filter((startsAt): startsAt is string => Boolean(startsAt))
    .map(cancelClosesAt)
    .filter((close) => close > now.getTime())
    .sort((a, b) => a - b);
  return closes[0] === undefined ? undefined : new Date(closes[0]);
}

/** The lesson's topic: the teacher's for that date, else the parent's; null leaves it to them. */
export const topicOf = (booking: Booking) =>
  booking.nextLesson?.topic ?? booking.title ?? booking.topic ?? null;

/** The teachers by their soonest free time; those with none come last, by name. */
export function soonestFirst(teachers: FamilyTeacher[], now: Date): FamilyTeacher[] {
  const at = new Map(
    teachers.map((teacher) => [
      teacher.id,
      soonestFree(teacher, now)?.at ?? Number.MAX_SAFE_INTEGER,
    ]),
  );
  return [...teachers].sort(
    (a, b) =>
      (at.get(a.id) ?? 0) - (at.get(b.id) ?? 0) || (a.name ?? "").localeCompare(b.name ?? ""),
  );
}

/**
 * The family's sessions after a booking: the new lesson, and its time no longer free with that
 * teacher for any child, nor with any teacher for that child (as the API counts them).
 */
export function withBooking(family: FamilySessions, booking: Booking): FamilySessions {
  const left = (slots: FreeSlot[]) =>
    slots.filter((slot) => slot.weekday !== booking.weekday || slot.start !== booking.start);
  return {
    ...family,
    bookings: [...family.bookings, booking],
    teachers: family.teachers.map((teacher) => ({
      ...teacher,
      // Only in the same zone can the hours be compared; the API refuses the others
      childSlots:
        teacher.timeZone !== booking.timeZone
          ? teacher.childSlots
          : Object.fromEntries(
              Object.entries(teacher.childSlots).map(([childId, slots]) => [
                childId,
                teacher.id === booking.teacherId || childId === booking.childId
                  ? left(slots)
                  : slots,
              ]),
            ),
    })),
  };
}

/** The family's sessions after one lesson is cancelled: the weekly lesson, with its next lesson. */
export function withLesson(family: FamilySessions, booking: Booking): FamilySessions {
  return {
    ...family,
    bookings: family.bookings.map((item) => (item.id === booking.id ? booking : item)),
  };
}

/** The family's sessions without a weekly lesson that is gone. */
export function withoutBooking(family: FamilySessions, booking: Booking): FamilySessions {
  return { ...family, bookings: family.bookings.filter((item) => item.id !== booking.id) };
}
