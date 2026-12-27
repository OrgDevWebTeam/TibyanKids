// The past lessons of a weekly booking (FE-08), worked out from the booking, with a fixed clock
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.NODE_ENV ??= "development";
process.env.DATABASE ??= "mongodb://test:<PASSWORD>@127.0.0.1:1/test";
process.env.DATABASE_PASSWORD ??= "test";
process.env.JWT_SECRET ??= randomBytes(32).toString("hex");

const { pastLessons } = await import("../../../src/features/teaching/services/pastLessons.js");

// Monday 16:00 in Amman (13:00 UTC), 30 minutes, booked on Friday 20 November 2026
const booking = {
  weekday: 1,
  start: 16 * 60,
  minutes: 30,
  timeZone: "Asia/Amman",
  createdAt: new Date("2026-11-20T10:00:00Z"),
  cancelledAt: null,
};
const NOW = new Date("2026-12-11T12:00:00Z");
const RANGE = { from: "2026-11-20", to: "2026-12-11", now: NOW };
const dates = (lessons) => lessons.map((lesson) => lesson.date);

describe("past lessons of a weekly booking", () => {
  it("lists every Monday of the range that is over, oldest first", () => {
    assert.deepEqual(dates(pastLessons(booking, RANGE)), [
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
    ]);
  });

  it("gives the times in the booking's time zone, with the room opening 15 minutes early", () => {
    const [first] = pastLessons(booking, RANGE);
    assert.deepEqual(first.startsAt, new Date("2026-11-23T13:00:00Z"));
    assert.deepEqual(first.opensAt, new Date("2026-11-23T12:45:00Z"));
    assert.deepEqual(first.endsAt, new Date("2026-11-23T13:30:00Z"));
  });

  it("has no lesson before the booking was made", () => {
    // Booked on Monday 23 November at 17:00 in Amman, after that day's lesson
    const late = { ...booking, createdAt: new Date("2026-11-23T14:00:00Z") };
    assert.deepEqual(dates(pastLessons(late, RANGE)), ["2026-11-30", "2026-12-07"]);
  });

  it("stops when the booking is cancelled", () => {
    const cancelled = { ...booking, cancelledAt: new Date("2026-12-05T09:00:00Z") };
    assert.deepEqual(dates(pastLessons(cancelled, RANGE)), ["2026-11-23", "2026-11-30"]);
  });

  it("keeps a lesson that had already started when the booking was cancelled", () => {
    const cancelled = { ...booking, cancelledAt: new Date("2026-12-07T13:10:00Z") };
    assert.equal(dates(pastLessons(cancelled, RANGE)).at(-1), "2026-12-07");
  });

  it("leaves out a lesson that has not ended yet", () => {
    const during = { ...RANGE, now: new Date("2026-12-07T13:15:00Z") };
    assert.deepEqual(dates(pastLessons(booking, during)), ["2026-11-23", "2026-11-30"]);
    const atTheEnd = { ...RANGE, now: new Date("2026-12-07T13:30:00Z") };
    assert.equal(dates(pastLessons(booking, atTheEnd)).at(-1), "2026-12-07");
  });

  it("includes both ends of the range", () => {
    const oneDay = { from: "2026-11-30", to: "2026-11-30", now: NOW };
    assert.deepEqual(dates(pastLessons(booking, oneDay)), ["2026-11-30"]);
    const noMonday = { from: "2026-12-01", to: "2026-12-06", now: NOW };
    assert.deepEqual(pastLessons(booking, noMonday), []);
  });
});
