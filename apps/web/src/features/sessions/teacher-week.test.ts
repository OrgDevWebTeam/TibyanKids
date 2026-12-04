import { describe, expect, it } from "vitest";
import { type Booking } from "./sessions-api";
import {
  bookedCells,
  cellsOf,
  changesBetween,
  upcomingDays,
  weekDays,
  windowsFrom,
} from "./teacher-week";

const booking = (id: string, weekday: Booking["weekday"], start: string, end: string) => ({
  id,
  teacherId: "t1",
  childId: "c1",
  weekday,
  start,
  end,
  minutes: 30,
  timeZone: "Asia/Amman",
});

describe("cellsOf", () => {
  it("shows the whole hours a window covers on the grid", () => {
    const cells = cellsOf([{ weekday: 1, start: "09:00", end: "11:30" }]);
    expect([...cells].sort()).toEqual(["1:10", "1:9"]);
  });

  it("leaves out hours before 8 AM, after 7 PM and parts of an hour", () => {
    const cells = cellsOf([
      { weekday: 2, start: "06:00", end: "08:45" },
      { weekday: 2, start: "19:00", end: "22:00" },
    ]);
    expect([...cells]).toEqual(["2:19"]);
  });
});

describe("windowsFrom", () => {
  it("joins hours next to each other into one window", () => {
    const windows = windowsFrom(new Set(["1:9", "1:10", "1:16", "3:9"] as const), []);
    expect(windows).toEqual([
      { weekday: 1, start: "09:00", end: "11:00" },
      { weekday: 1, start: "16:00", end: "17:00" },
      { weekday: 3, start: "09:00", end: "10:00" },
    ]);
  });

  it("keeps the hours the grid does not show as they were", () => {
    const before = [
      { weekday: 4 as const, start: "06:30", end: "09:00" },
      { weekday: 4 as const, start: "19:00", end: "21:00" },
    ];
    expect(windowsFrom(new Set(["4:8", "4:19"] as const), before)).toEqual([
      { weekday: 4, start: "06:30", end: "09:00" },
      { weekday: 4, start: "19:00", end: "21:00" },
    ]);
    // Removing the grid's hours keeps the rest.
    expect(windowsFrom(new Set(), before)).toEqual([
      { weekday: 4, start: "06:30", end: "08:00" },
      { weekday: 4, start: "20:00", end: "21:00" },
    ]);
  });

  it("gives back what it read when nothing changed", () => {
    const before = [{ weekday: 0 as const, start: "10:00", end: "12:00" }];
    expect(windowsFrom(cellsOf(before), before)).toEqual(before);
  });
});

describe("bookedCells", () => {
  it("locks every hour a lesson touches", () => {
    const cells = bookedCells([
      booking("b1", 3, "17:00", "17:30"),
      booking("b2", 1, "09:45", "10:15"),
    ]);
    expect([...cells.keys()].sort()).toEqual(["1:10", "1:9", "3:17"]);
    expect(cells.get("3:17")?.id).toBe("b1");
  });
});

describe("changesBetween", () => {
  it("counts hours added and removed", () => {
    expect(
      changesBetween(new Set(["1:9", "1:10"] as const), new Set(["1:10", "2:9", "2:10"] as const)),
    ).toBe(3);
    expect(changesBetween(new Set(["1:9"] as const), new Set(["1:9"] as const))).toBe(0);
  });
});

describe("weekDays", () => {
  it("starts the week on Monday", () => {
    // Thursday 3 December 2026
    const days = weekDays({ year: 2026, month: 12, day: 3 }, 4);
    expect(days[0]).toEqual({ year: 2026, month: 11, day: 30 });
    expect(days[6]).toEqual({ year: 2026, month: 12, day: 6 });
  });

  it("keeps Sunday as the last day of its week", () => {
    const days = weekDays({ year: 2026, month: 12, day: 6 }, 0);
    expect(days[0]).toEqual({ year: 2026, month: 11, day: 30 });
  });
});

describe("upcomingDays", () => {
  // Thursday 3 December 2026, 4:00 PM
  const now = { today: { year: 2026, month: 12, day: 3 }, weekday: 4 as const, minute: 16 * 60 };

  it("puts each lesson on its next day, soonest first, grouped by day", () => {
    const days = upcomingDays(
      [
        booking("fri", 5, "10:00", "10:30"),
        booking("thu-late", 4, "18:00", "18:30"),
        booking("thu", 4, "17:00", "17:30"),
        booking("wed", 3, "17:00", "17:30"),
      ],
      now,
    );
    expect(days.map(({ day, lessons }) => [day.day, lessons.map((l) => l.booking.id)])).toEqual([
      [3, ["thu", "thu-late"]],
      [4, ["fri"]],
      [9, ["wed"]],
    ]);
  });

  it("moves a lesson that already ended today to next week", () => {
    const [day] = upcomingDays([booking("thu-morning", 4, "09:00", "09:30")], now);
    expect(day?.day).toEqual({ year: 2026, month: 12, day: 10 });
  });

  it("has no days without lessons", () => {
    expect(upcomingDays([], now)).toEqual([]);
  });
});
