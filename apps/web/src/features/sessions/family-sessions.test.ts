import { describe, expect, it } from "vitest";
import { type ApiResult } from "@/lib/api/client";
import {
  type FamilySessions,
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
import { type Booking, type ChildTeachers, type Teacher } from "./sessions-api";

// Thursday 3 December 2026, 17:10 in Amman (UTC+3).
const NOW = new Date(Date.UTC(2026, 11, 3, 14, 10));

const teacher = (id: string, overrides: Partial<Teacher> = {}): Teacher => ({
  id,
  name: `Teacher ${id}`,
  timeZone: "Asia/Amman",
  windows: [{ weekday: 5, start: "16:00", end: "18:00" }],
  taken: [],
  nationality: null,
  yearsOfExperience: null,
  subjects: [],
  ...overrides,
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
    expect(lessons.map(canCancel)).toEqual([false, true, true]);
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
    const busy = teacher("busy", { windows: [] });
    const friday = teacher("friday");
    const today = teacher("today", { windows: [{ weekday: 4, start: "18:00", end: "19:00" }] });
    expect(
      soonestFirst(
        [
          { ...busy, childIds: [] },
          { ...friday, childIds: [] },
          { ...today, childIds: [] },
        ],
        30,
        NOW,
      ).map((item) => item.id),
    ).toEqual(["today", "friday", "busy"]);
  });
});

describe("withBooking and withoutBooking", () => {
  const family: FamilySessions = {
    bookingMinutes: 30,
    teachers: [{ ...teacher("t1"), childIds: ["c1"] }],
    bookings: [],
  };

  it("adds the lesson and takes its time, then gives it back", () => {
    const booked = withBooking(family, booking("b1"));
    expect(booked.bookings.map((item) => item.id)).toEqual(["b1"]);
    expect(booked.teachers[0]?.taken).toEqual([{ weekday: 5, start: "16:00" }]);

    const cancelled = withoutBooking(booked, booking("b1"));
    expect(cancelled.bookings).toEqual([]);
    expect(cancelled.teachers[0]?.taken).toEqual([]);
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

  it("closes cancelling exactly 24 hours before the start", () => {
    const at = (iso: string) => upcomingFirst([booking("b1", next("2026-12-04", iso))], NOW)[0]!;
    expect(canCancel(at("2026-12-04T14:10:00.000Z"))).toBe(true);
    expect(canCancel(at("2026-12-04T14:09:30.000Z"))).toBe(false);
  });

  it("gives the soonest moment cancelling closes that is still to come", () => {
    const bookings = [
      booking("b1", next("2026-12-05", "2026-12-05T13:00:00.000Z")),
      booking("b2", next("2026-12-04", "2026-12-04T15:00:00.000Z")),
      // Already within 24 hours: it closed before now.
      booking("b3", next("2026-12-03", "2026-12-03T15:00:00.000Z")),
    ];
    expect(nextCancelClose(bookings, NOW)?.toISOString()).toBe("2026-12-03T15:00:00.000Z");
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
