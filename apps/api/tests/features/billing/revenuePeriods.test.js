import { describe, it } from "node:test";
import assert from "node:assert/strict";

process.env.NODE_ENV ??= "development";
process.env.DATABASE ??= "mongodb://x:<PASSWORD>@localhost/x";
process.env.DATABASE_PASSWORD ??= "x";
process.env.JWT_SECRET ??= "x".repeat(32);
const { comparedWith, daysIn, groupingOf, groupsOf, lastIsOpen, periodDays } =
  await import("../../../src/features/billing/services/revenuePeriods.js");

// Every expected date is read from a calendar. 6 December 2026 is a Sunday.
const range = (from, to) => ({ from, to });

describe("revenue periods", () => {
  it("starts weeks on Monday, and ends each period today", () => {
    const of = (kind, today) => periodDays(kind, today, "2026-02-01");
    assert.deepEqual(of("week", "2026-12-06"), range("2026-11-30", "2026-12-06"));
    assert.deepEqual(of("week", "2026-12-07"), range("2026-12-07", "2026-12-07"));
    assert.deepEqual(of("month", "2026-12-06"), range("2026-12-01", "2026-12-06"));
    assert.deepEqual(of("year", "2026-12-06"), range("2026-01-01", "2026-12-06"));
    assert.deepEqual(of("all", "2026-12-06"), range("2026-02-01", "2026-12-06"));
  });

  it("compares with the equal time before", () => {
    const cases = [
      ["week", "2026-11-30", "2026-12-02", "2026-11-23", "2026-11-25", "week"],
      ["month", "2026-12-01", "2026-12-06", "2026-11-01", "2026-11-06", "dates"],
      // The month before is shorter
      ["month", "2026-03-01", "2026-03-31", "2026-02-01", "2026-02-28", "dates"],
      ["month", "2026-01-01", "2026-01-15", "2025-12-01", "2025-12-15", "dates"],
      ["year", "2026-01-01", "2026-12-06", "2025-01-01", "2025-12-06", "dates"],
      ["year", "2028-01-01", "2028-02-29", "2027-01-01", "2027-02-28", "dates"],
      // Whole months
      ["custom", "2026-09-01", "2026-11-30", "2026-06-01", "2026-08-31", "months"],
      ["custom", "2026-02-01", "2026-02-28", "2026-01-01", "2026-01-31", "months"],
      ["custom", "2025-12-01", "2026-01-31", "2025-10-01", "2025-11-30", "months"],
      // Any other days
      ["custom", "2026-09-02", "2026-09-11", "2026-08-23", "2026-09-01", "dates"],
      ["custom", "2026-09-05", "2026-09-05", "2026-09-04", "2026-09-04", "dates"],
    ];
    for (const [kind, from, to, beforeFrom, beforeTo, label] of cases)
      assert.deepEqual(
        comparedWith(kind, range(from, to)),
        { ...range(beforeFrom, beforeTo), label },
        from,
      );
    assert.equal(comparedWith("all", range("2026-02-01", "2026-12-06")), null);
  });

  it("groups by day, week and month at the right lengths", () => {
    const lengths = [
      [31, "2026-01-31", "day"],
      [32, "2026-02-01", "week"],
      [182, "2026-07-01", "week"],
      [183, "2026-07-02", "month"],
    ];
    for (const [days, to, grouping] of lengths) {
      assert.equal(daysIn(range("2026-01-01", to)), days);
      assert.equal(groupingOf("custom", range("2026-01-01", to), "2026-12-06"), grouping);
    }
    assert.equal(groupingOf("year", range("2026-01-01", "2026-01-03"), "2026-01-03"), "month");
    const all = (today) => groupingOf("all", range("2026-02-10", today), today);
    assert.equal(all("2026-03-01"), "day");
    assert.equal(all("2026-04-09"), "week");
    assert.equal(all("2026-04-10"), "month");
  });

  it("has every group once, cut to the dates, with weeks from the first day", () => {
    const weeks = groupsOf("week", range("2026-09-01", "2026-11-30"));
    assert.equal(weeks.length, 13);
    assert.deepEqual(weeks[0], range("2026-09-01", "2026-09-07"));
    assert.deepEqual(weeks[1], range("2026-09-08", "2026-09-14"));
    assert.deepEqual(weeks.at(-1), range("2026-11-24", "2026-11-30"));
    assert.deepEqual(groupsOf("week", range("2026-09-01", "2026-09-10")).at(-1), {
      from: "2026-09-08",
      to: "2026-09-10",
    });
    assert.deepEqual(groupsOf("month", range("2026-01-20", "2026-03-05")), [
      range("2026-01-20", "2026-01-31"),
      range("2026-02-01", "2026-02-28"),
      range("2026-03-01", "2026-03-05"),
    ]);
    assert.equal(groupsOf("day", range("2026-02-27", "2026-03-02")).length, 4);
    assert.equal(groupsOf("day", range("2026-02-27", "2026-02-27")).length, 1);
  });

  it("says when the last group is still going on", () => {
    const open = (grouping, from, to, today) =>
      lastIsOpen(grouping, groupsOf(grouping, range(from, to)), today);
    assert.equal(open("month", "2026-02-01", "2026-12-06", "2026-12-06"), true);
    assert.equal(open("month", "2026-02-01", "2026-12-31", "2026-12-31"), false);
    // It ended before today, so it is cut and not open
    assert.equal(open("month", "2026-01-01", "2026-11-15", "2026-12-06"), false);
    assert.equal(open("week", "2026-10-20", "2026-12-06", "2026-12-06"), true);
    assert.equal(open("week", "2026-10-19", "2026-12-06", "2026-12-06"), false);
    assert.equal(open("day", "2026-12-01", "2026-12-06", "2026-12-06"), false);
  });
});
