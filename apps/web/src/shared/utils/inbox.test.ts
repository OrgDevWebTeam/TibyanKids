import { describe, expect, it } from "vitest";
import { appendPage, groupByDay, noticeAge, pastDay } from "./inbox";
import { type ParentNotification } from "@/shared/api/notifications-api";

const item = (id: string, createdAt: string): ParentNotification => ({
  id,
  type: "daily_summary",
  title: { en: "Layla's day", ar: "يوم ليلى" },
  read: false,
  createdAt,
});

describe("groupByDay", () => {
  it("puts today's notifications apart from the earlier ones, in order", () => {
    const now = new Date(2026, 11, 3, 18, 0);
    const groups = groupByDay(
      [
        item("a", new Date(2026, 11, 3, 9, 0).toISOString()),
        item("b", new Date(2026, 11, 2, 23, 0).toISOString()),
        item("c", new Date(2026, 10, 30, 8, 0).toISOString()),
      ],
      now,
    );
    expect(groups.today.map((n) => n.id)).toEqual(["a"]);
    expect(groups.past.map((n) => n.id)).toEqual(["b", "c"]);
  });
});

describe("pastDay", () => {
  it("names yesterday, then the weekday for six days, then the date", () => {
    const now = new Date(2026, 11, 17, 0, 30);
    const on = (day: number) => pastDay(new Date(2026, 11, day, 23, 0), now);
    expect(on(16)).toBe("yesterday");
    expect(on(15)).toBe("weekday");
    expect(on(11)).toBe("weekday");
    // The same weekday as today would read as today.
    expect(on(10)).toBe("date");
    expect(pastDay(new Date(2025, 11, 15, 12, 0), now)).toBe("date");
  });
});

describe("noticeAge", () => {
  const now = new Date(2026, 11, 13, 9, 30);
  const at = (day: number, hour: number, minute: number) => new Date(2026, 11, day, hour, minute);

  it("counts minutes in the first hour, and under a minute is now", () => {
    expect(noticeAge(at(13, 9, 30), now)).toEqual({ unit: "now" });
    expect(noticeAge(at(13, 9, 31), now)).toEqual({ unit: "now" });
    expect(noticeAge(at(13, 9, 20), now)).toEqual({ unit: "minutes", count: 10 });
    expect(noticeAge(at(13, 8, 31), now)).toEqual({ unit: "minutes", count: 59 });
  });

  it("counts whole hours on the same day", () => {
    expect(noticeAge(at(13, 8, 30), now)).toEqual({ unit: "hours", count: 1 });
    expect(noticeAge(at(13, 0, 5), now)).toEqual({ unit: "hours", count: 9 });
  });

  it("calls last night yesterday, and anything older takes its date", () => {
    expect(noticeAge(at(12, 23, 50), now)).toEqual({ unit: "yesterday" });
    expect(noticeAge(at(12, 0, 0), now)).toEqual({ unit: "yesterday" });
    expect(noticeAge(at(11, 23, 59), now)).toEqual({ unit: "date" });
    expect(noticeAge(at(2, 10, 0), now)).toEqual({ unit: "date" });
  });

  it("finds yesterday across a month", () => {
    const first = new Date(2026, 11, 1, 8, 0);
    expect(noticeAge(new Date(2026, 10, 30, 20, 0), first)).toEqual({ unit: "yesterday" });
  });
});

describe("appendPage", () => {
  it("adds the older page without repeating a notification", () => {
    const shown = [item("a", "2026-12-03T09:00:00Z"), item("b", "2026-12-02T09:00:00Z")];
    const page = [item("b", "2026-12-02T09:00:00Z"), item("c", "2026-12-01T09:00:00Z")];
    expect(appendPage(shown, page).map((n) => n.id)).toEqual(["a", "b", "c"]);
  });
});
