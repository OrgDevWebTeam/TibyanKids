import { describe, expect, it } from "vitest";
import { type Booking } from "@/shared/api/sessions-api";
import {
  bookedCells,
  cellsOf,
  changesBetween,
  oneOffCells,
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

  it("shows the first and the last hour of the day, and leaves out parts of an hour", () => {
    const cells = cellsOf([
      { weekday: 2, start: "00:00", end: "01:45" },
      { weekday: 2, start: "22:00", end: "24:00" },
    ]);
    expect([...cells]).toEqual(["2:0", "2:22", "2:23"]);
  });
});

describe("oneOffCells", () => {
  // Saturday 5 December 2026, 16:30 to 18:05 in Amman (UTC+3)
  const session = { startsAt: "2026-12-05T13:30:00.000Z", endsAt: "2026-12-05T15:05:00.000Z" };
  const week = (day: number) => weekDays({ year: 2026, month: 12, day }, 4);

  it("takes every hour the session touches, in its own week only", () => {
    expect([...oneOffCells([session], week(3), "Asia/Amman").keys()]).toEqual([
      "6:16",
      "6:17",
      "6:18",
    ]);
    expect(oneOffCells([session], week(10), "Asia/Amman").size).toBe(0);
  });

  it("leaves the next hour free when the session ends on it", () => {
    const hour = { startsAt: "2026-12-05T13:00:00.000Z", endsAt: "2026-12-05T14:00:00.000Z" };
    expect([...oneOffCells([hour], week(3), "Asia/Amman").keys()]).toEqual(["6:16"]);
  });
});

describe("windowsFrom", () => {
  it("joins hours next to each other into one window", () => {
    const windows = windowsFrom(new Set(["1:9", "1:10", "1:16", "3:9"] as const));
    expect(windows).toEqual([
      { weekday: 1, start: "09:00", end: "11:00" },
      { weekday: 1, start: "16:00", end: "17:00" },
      { weekday: 3, start: "09:00", end: "10:00" },
    ]);
  });

  it("ends a day at 24:00, apart from the next day's first hour", () => {
    expect(windowsFrom(new Set(["4:23", "5:0"] as const))).toEqual([
      { weekday: 4, start: "23:00", end: "24:00" },
      { weekday: 5, start: "00:00", end: "01:00" },
    ]);
  });

  it("gives back what it read when nothing changed", () => {
    const before = [{ weekday: 0 as const, start: "00:00", end: "24:00" }];
    expect(windowsFrom(cellsOf(before))).toEqual(before);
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

  it("locks the next day's first hour for a lesson past midnight", () => {
    const cells = bookedCells([booking("b1", 6, "23:45", "24:15")]);
    expect([...cells.keys()]).toEqual(["6:23", "0:0"]);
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
