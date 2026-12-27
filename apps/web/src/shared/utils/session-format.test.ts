import { describe, expect, it } from "vitest";
import {
  dayAndMonth,
  formatTimeRange,
  happenedAt,
  isolate,
  lessonHours,
  longDay,
  zoneName,
} from "./session-format";

describe("formatTimeRange", () => {
  it("writes the hours only, for a lesson that ends at midnight or after it", () => {
    const range = (start: string, end: string) =>
      formatTimeRange("en", start, end).replace(/\s/g, " ");
    expect(range("17:00", "17:30")).toBe("5:00–5:30 PM");
    expect(range("23:30", "24:00")).toBe("11:30 PM–12:00 AM");
    expect(range("23:45", "24:15")).toBe("11:45 PM–12:15 AM");
  });
});

describe("lessonHours", () => {
  it("writes the hours with spaces around the dash", () => {
    // The browser puts a narrow no-break space before PM.
    expect(lessonHours("en", "17:00", "17:30").replace(/\s/g, " ")).toBe("5:00 – 5:30 PM");
  });
});

describe("dayAndMonth", () => {
  it("writes the dashboard's day as the design does in both languages", () => {
    const day = { year: 2026, month: 12, day: 3 };
    expect(dayAndMonth("en", day)).toBe("Thursday, 3 December");
    expect(dayAndMonth("ar", day)).toBe("الخميس 3 ديسمبر");
  });
});

describe("longDay", () => {
  it("writes the whole date, day first", () => {
    expect(longDay("en", { year: 2026, month: 12, day: 3 })).toBe("Thursday 3 December 2026");
  });
});

describe("zoneName", () => {
  it("names the family city and its offset, isolated", () => {
    const now = new Date("2026-12-03T15:00:00Z");
    expect(zoneName("en", "{city} ({offset})", "Asia/Amman", now)).toBe(isolate("Amman (GMT+3)"));
    expect(zoneName("ar", "{city} ({offset})", "Asia/Amman", now)).toBe(isolate("عمّان (GMT+3)"));
  });
});

describe("happenedAt", () => {
  // Thursday 3 December 2026, 6:00 PM in Amman (GMT+3)
  const now = new Date("2026-12-03T15:00:00Z");

  it("knows a time today, in the family time zone", () => {
    const at = happenedAt("en", "2026-12-03T13:12:00Z", "Asia/Amman", now);
    expect({ ...at, time: at.time.replace(/\s/g, " ") }).toEqual({
      today: true,
      day: "Thu 3 Dec",
      time: "4:12 PM",
    });
  });

  it("names the day of an older time", () => {
    const at = happenedAt("en", "2026-12-02T15:05:00Z", "Asia/Amman", now);
    expect(at).toMatchObject({ today: false, day: "Wed 2 Dec" });
    expect(at.time.replace(/\s/g, " ")).toBe("6:05 PM");
  });

  it("counts the day in Amman, not in UTC", () => {
    // 11:30 PM UTC on the 2nd is 2:30 AM on the 3rd in Amman
    const at = happenedAt("en", "2026-12-02T23:30:00Z", "Asia/Amman", now);
    expect(at.today).toBe(true);
    expect(at.time.replace(/\s/g, " ")).toBe("2:30 AM");
  });
});
