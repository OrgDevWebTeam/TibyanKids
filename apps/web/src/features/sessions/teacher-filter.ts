import { type Subject } from "@/lib/api/teacher-profile";
import { type FamilyTeacher } from "./family-sessions";
import {
  type CalendarDay,
  type DaySlot,
  freeTimesOn,
  soonestFree,
  weekdayOf,
  zonedNow,
} from "./weekly-time";

// The filter of Book a one-to-one session (Figma "Parent Dashboard", section 14, PD/Filter): the
// subject, the nationality, the teacher, and a day with or without a time. A family has few
// teachers and the API sends them all, so they are filtered here (docs/contracts/teacher-profile.md).

/** What the parent looks for; null is any. A time always has a day. */
export type TeacherFilter = {
  subject: Subject | null;
  /** ISO 3166-1 two-letter code. */
  nationality: string | null;
  teacherId: string | null;
  day: CalendarDay | null;
  /** Minutes after midnight. */
  start: number | null;
};

export const NO_FILTER: TeacherFilter = {
  subject: null,
  nationality: null,
  teacherId: null,
  day: null,
  start: null,
};

/** Whether the filter asks for anything. */
export const isFiltering = (filter: TeacherFilter) =>
  Object.values(filter).some((value) => value !== null);

/** The teachers the filter leaves, in the order they came. */
export function filterTeachers(
  teachers: FamilyTeacher[],
  filter: TeacherFilter,
  minutes: number,
  now: Date,
): FamilyTeacher[] {
  const { subject, nationality, teacherId, day } = filter;
  return teachers.filter(
    (teacher) =>
      (subject === null || teacher.subjects.includes(subject)) &&
      (nationality === null || teacher.nationality === nationality) &&
      (teacherId === null || teacher.id === teacherId) &&
      (day === null || slotToBook(teacher, filter, minutes, now) !== undefined),
  );
}

/**
 * The time Book offers: the day and time of the filter, the first free time of its day when it has
 * no time, else the teacher's soonest. Undefined when the teacher is not free then.
 */
export function slotToBook(
  teacher: FamilyTeacher,
  { day, start }: Pick<TeacherFilter, "day" | "start">,
  minutes: number,
  now: Date,
): DaySlot | undefined {
  const zoned = zonedNow(now, teacher.timeZone);
  if (!day) return soonestFree(teacher, minutes, zoned);
  const times = freeTimesOn(teacher, minutes, day, zoned);
  const found = start === null ? times[0] : times.find((time) => time === start);
  return found === undefined ? undefined : { day, weekday: weekdayOf(day), start: found };
}

/** Every time at least one of the teachers is free on a day, earliest first. */
export function timesOfAny(
  teachers: FamilyTeacher[],
  minutes: number,
  day: CalendarDay,
  now: Date,
): number[] {
  const times = teachers.flatMap((teacher) =>
    freeTimesOn(teacher, minutes, day, zonedNow(now, teacher.timeZone)),
  );
  return [...new Set(times)].sort((a, b) => a - b);
}

const NOON = 12 * 60;
const EVENING = 17 * 60;

/** A day's times as the design groups them: the evening starts at 5 PM. */
export const partsOfDay = (times: number[]) => ({
  morning: times.filter((time) => time < NOON),
  afternoon: times.filter((time) => time >= NOON && time < EVENING),
  evening: times.filter((time) => time >= EVENING),
});

/** The nationalities the teachers have, each once. */
export const nationalitiesOf = (teachers: FamilyTeacher[]): string[] => [
  ...new Set(teachers.flatMap((teacher) => teacher.nationality ?? [])),
];

/**
 * The subject of a new lesson: the one filtered by when the teacher gives it, else their only one.
 * Null when they give both, or have not said: the teacher decides.
 */
export function subjectToBook(teacher: FamilyTeacher, wanted: Subject | null): Subject | null {
  if (wanted && teacher.subjects.includes(wanted)) return wanted;
  return teacher.subjects.length === 1 ? (teacher.subjects[0] ?? null) : null;
}
