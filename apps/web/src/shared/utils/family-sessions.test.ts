import { describe, expect, it } from "vitest";
import { type ApiResult } from "@/shared/api/client";
import {
  type FamilySessions,
  type FamilyTeacher,
  forChild,
  mergeFamily,
  soonestFirst,
  canCancel,
  canJoin,
  nextCancelClose,
  topicOf,
  upcomingFirst,
  withBooking,
  withLesson,
  withoutBooking,
} from "./family-sessions";
import {
  type Booking,
  type ChildTeachers,
  type FreeSlot,
  type Teacher,
} from "@/shared/api/sessions-api";

// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

// Friday 16:00 and Saturday 09:00 in Amman.
const FRIDAY: FreeSlot = {
  weekday: 5,
  start: "16:00",
  date: "2026-12-04",
  startsAt: "2026-12-04T13:00:00.000Z",
};
const SATURDAY: FreeSlot = {
  weekday: 6,
  start: "09:00",
  date: "2026-12-05",
  startsAt: "2026-12-05T06:00:00.000Z",
};

const teacher = (id: string, overrides: Partial<Teacher> = {}): Teacher => ({
  id,
  name: `Teacher ${id}`,
  timeZone: "Asia/Amman",
  freeSlots: [FRIDAY],
  busySlots: [],
  nationality: null,
  yearsOfExperience: null,
  subjects: [],
  ...overrides,
});

const familyTeacher = (id: string, childSlots: Record<string, FreeSlot[]>): FamilyTeacher => ({
  ...teacher(id),
  childIds: Object.keys(childSlots),
  familyTimeZone: "Asia/Amman",
  childSlots,
  childBusy: {},
});

const booking = (id: string, overrides: Partial<Booking> = {}): Booking => ({
  id,
  teacherId: "t1",
  childId: "c1",
  weekday: 5,
  start: "16:00",
  end: "16:30",
  minutes: 30,
  timeZone: "Asia/Amman",
  hasMeetingLink: true,
  ...overrides,
});

const ok = <T>(data: T): ApiResult<T> => ({ ok: true, data });
const fail = (kind: "forbidden" | "server"): ApiResult<never> => ({ ok: false, error: { kind } });
const teachers = (...list: Teacher[]): ApiResult<ChildTeachers> =>
  ok({ bookingMinutes: 30, teachers: list });

describe("mergeFamily", () => {
  it("puts every child's teachers together, with the children each one teaches", () => {
    const family = mergeFamily([
      { childId: "c1", teachers: teachers(teacher("t1")), bookings: ok([booking("b1")]) },
      {
        childId: "c2",
        teachers: teachers(teacher("t1"), teacher("t2")),
        bookings: ok([booking("b2", { childId: "c2" })]),
      },
    ]);
    expect(family?.bookingMinutes).toBe(30);
    expect(family?.teachers.map((item) => [item.id, item.childIds])).toEqual([
      ["t1", ["c1", "c2"]],
      ["t2", ["c2"]],
    ]);
    expect(family?.bookings.map((item) => item.id)).toEqual(["b1", "b2"]);
  });

  it("keeps the times each child can book, and the family's time zone", () => {
    const answer = (childId: string, ...freeSlots: FreeSlot[]) => ({
      childId,
      teachers: ok({
        bookingMinutes: 30,
        familyTimeZone: "Europe/London",
        teachers: [teacher("t1", { freeSlots })],
      }),
      bookings: ok([]),
    });
    const merged = mergeFamily([answer("c1", FRIDAY, SATURDAY), answer("c2", SATURDAY)]);
    const both = merged!.teachers[0]!;
    expect(both.familyTimeZone).toBe("Europe/London");
    expect(forChild(both, "c1").freeSlots).toEqual([FRIDAY, SATURDAY]);
    expect(forChild(both, "c2").freeSlots).toEqual([SATURDAY]);
    expect(forChild(both, undefined).freeSlots).toEqual([]);
  });

  it("skips a child the API refuses (no active consent)", () => {
    const family = mergeFamily([
      { childId: "c1", teachers: fail("forbidden"), bookings: fail("forbidden") },
      { childId: "c2", teachers: teachers(teacher("t2")), bookings: ok([]) },
    ]);
    expect(family?.teachers.map((item) => item.id)).toEqual(["t2"]);
  });

  it("fails as a whole when any answer fails otherwise", () => {
    expect(
      mergeFamily([{ childId: "c1", teachers: teachers(), bookings: fail("server") }]),
    ).toBeUndefined();
  });

  it("has nothing, with the default lesson length, for a family without children", () => {
    expect(mergeFamily([])).toEqual({ bookingMinutes: 30, teachers: [], bookings: [] });
  });
});

describe("upcomingFirst", () => {
  it("orders lessons by the next day they fall on, today's first while not over", () => {
    const lessons = upcomingFirst(
      [
        booking("saturday", { weekday: 6 }),
        booking("thursday-over", { weekday: 4, start: "16:00", end: "16:30" }),
        booking("thursday-later", { weekday: 4, start: "17:30", end: "18:00" }),
      ],
      NOW,
    );
    expect(lessons.map((item) => [item.booking.id, item.day.day])).toEqual([
      ["thursday-later", 3],
      ["saturday", 5],
      ["thursday-over", 10],
    ]);
    // 20 minutes to the first; Saturday and next Thursday at 16:00 are 70 minutes short of two
    // and seven days.
    expect(lessons.map((item) => item.until)).toEqual([20, 2 * 1440 - 70, 7 * 1440 - 70]);
    expect(lessons.map(canCancel)).toEqual([true, true, true]);
  });
});

describe("canJoin", () => {
  // Thursday 17:10 in Amman: what each lesson's Join says.
  const join = (overrides: Partial<Booking>) =>
    canJoin(upcomingFirst([booking("b1", { weekday: 4, ...overrides })], NOW)[0]!);

  it("opens from 15 minutes before the lesson until it ends", () => {
    expect(join({ start: "17:25", end: "17:55" })).toBe(true);
    expect(join({ start: "17:00", end: "17:30" })).toBe(true);
    expect(join({ start: "16:45", end: "17:15" })).toBe(true);
  });

  it("stays locked earlier, after the lesson, and while the teacher has saved no link", () => {
    expect(join({ start: "17:26", end: "17:56" })).toBe(false);
    expect(join({ start: "16:40", end: "17:10" })).toBe(false);
    expect(join({ start: "17:00", end: "17:30", hasMeetingLink: false })).toBe(false);
  });
});

describe("soonestFirst", () => {
  it("orders teachers by their soonest free time, those without one last", () => {
    const busy = { ...familyTeacher("busy", {}), freeSlots: [] };
    const friday = familyTeacher("friday", {});
    const saturday = { ...familyTeacher("saturday", {}), freeSlots: [SATURDAY] };
    expect(soonestFirst([busy, saturday, friday], NOW).map((item) => item.id)).toEqual([
      "friday",
      "saturday",
      "busy",
    ]);
  });
});

describe("withBooking and withoutBooking", () => {
  const family: FamilySessions = {
    bookingMinutes: 30,
    teachers: [
      familyTeacher("t1", { c1: [FRIDAY, SATURDAY], c2: [FRIDAY] }),
      familyTeacher("t2", { c1: [FRIDAY], c2: [FRIDAY] }),
    ],
    bookings: [],
  };

  it("adds the lesson and takes its time, from the teacher and from the child", () => {
    const booked = withBooking(family, booking("b1"));
    expect(booked.bookings.map((item) => item.id)).toEqual(["b1"]);
    expect(booked.teachers.map((item) => item.childSlots)).toEqual([
      { c1: [SATURDAY], c2: [] },
      { c1: [], c2: [FRIDAY] },
    ]);
    expect(withoutBooking(booked, booking("b1")).bookings).toEqual([]);
  });
});

describe("the API's next lesson", () => {
  // Friday 4 December 16:00 in Amman is 13:00 UTC; it is cancelled, so the 11th comes next.
  const next = (date: string, startsAt: string, topic: string | null = null) => ({
    nextLesson: { date, startsAt, endsAt: startsAt.replace(":00:00", ":30:00"), topic },
  });

  it("is the date and the start a lesson shows, so a cancelled date is skipped", () => {
    const [lesson] = upcomingFirst(
      [booking("b1", next("2026-12-11", "2026-12-11T13:00:00.000Z"))],
      NOW,
    );
    expect(lesson?.day).toEqual({ year: 2026, month: 12, day: 11 });
    // 7 days, 22 hours and 50 minutes ahead.
    expect(lesson?.until).toBe(7 * 1440 + 22 * 60 + 50);
  });

  it("is shown on the family's day and hour", () => {
    // Saturday 01:00 in Amman is Friday 22:00 in London.
    const late = booking("b1", {
      weekday: 6,
      start: "01:00",
      end: "01:30",
      nextLesson: {
        date: "2026-12-05",
        startsAt: "2026-12-04T22:00:00.000Z",
        endsAt: "2026-12-04T22:30:00.000Z",
        topic: null,
      },
    });
    expect(upcomingFirst([late], NOW, "Europe/London")[0]).toMatchObject({
      day: { year: 2026, month: 12, day: 4 },
      start: "22:00",
      end: "22:30",
    });
    expect(upcomingFirst([late], NOW)[0]).toMatchObject({ start: "01:00", end: "01:30" });
  });

  it("closes cancelling exactly 15 minutes before the start", () => {
    const at = (iso: string) => upcomingFirst([booking("b1", next("2026-12-04", iso))], NOW)[0]!;
    expect(canCancel(at("2026-12-03T14:25:00.000Z"))).toBe(true);
    expect(canCancel(at("2026-12-03T14:24:30.000Z"))).toBe(false);
  });

  it("gives the soonest moment cancelling closes that is still to come", () => {
    const bookings = [
      booking("b1", next("2026-12-05", "2026-12-05T13:00:00.000Z")),
      booking("b2", next("2026-12-04", "2026-12-04T15:00:00.000Z")),
      // Already within 15 minutes: it closed before now.
      booking("b3", next("2026-12-03", "2026-12-03T14:20:00.000Z")),
    ];
    expect(nextCancelClose(bookings, NOW)?.toISOString()).toBe("2026-12-04T14:45:00.000Z");
    expect(nextCancelClose([bookings[2]!], NOW)).toBeUndefined();
  });

  it("takes the topic of the date, else the parent's, else none", () => {
    expect(topicOf(booking("b1", { topic: "Letters", ...next("2026-12-04", "x", "Al-Fil") }))).toBe(
      "Al-Fil",
    );
    expect(topicOf(booking("b1", { topic: "Letters", ...next("2026-12-04", "x") }))).toBe(
      "Letters",
    );
    expect(topicOf(booking("b1"))).toBeNull();
  });

  it("puts the weekly lesson back with its new next lesson", () => {
    const family: FamilySessions = { bookingMinutes: 30, teachers: [], bookings: [booking("b1")] };
    const moved = booking("b1", next("2026-12-11", "2026-12-11T13:00:00.000Z"));
    expect(withLesson(family, moved).bookings).toEqual([moved]);
  });
});
