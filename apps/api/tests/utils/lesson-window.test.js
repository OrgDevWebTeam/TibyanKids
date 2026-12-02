// When a lesson's room is open (BE-09), with a fixed clock
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";

process.env.NODE_ENV ??= "development";
process.env.DATABASE ??= "mongodb://test:<PASSWORD>@127.0.0.1:1/test";
process.env.DATABASE_PASSWORD ??= "test";
process.env.JWT_SECRET ??= randomBytes(32).toString("hex");

const { lessonWindow } = await import("../../src/teaching/lessonRoom.js");

// Monday 30 November 2026, 16:00 in Amman is 13:00 UTC
const booking = { weekday: 1, start: 16 * 60, minutes: 30, timeZone: "Asia/Amman" };
const at = (iso) => new Date(iso);

describe("the lesson window (BE-09)", () => {
  it("opens 10 minutes early and closes when the lesson ends, in the booking's time zone", () => {
    assert.equal(lessonWindow(booking, at("2026-11-30T12:49:00Z")).open, false);
    const opening = lessonWindow(booking, at("2026-11-30T12:50:00Z"));
    assert.equal(opening.open, true);
    assert.deepEqual(opening.startsAt, at("2026-11-30T13:00:00Z"));
    assert.deepEqual(opening.closesAt, at("2026-11-30T13:30:00Z"));
    assert.equal(lessonWindow(booking, at("2026-11-30T13:29:59Z")).open, true);
  });

  it("after the lesson, points to next week's", () => {
    const later = lessonWindow(booking, at("2026-11-30T13:30:00Z"));
    assert.equal(later.open, false);
    assert.deepEqual(later.opensAt, at("2026-12-07T12:50:00Z"));
  });

  it("on another day, points to the next lesson day", () => {
    const sunday = lessonWindow(booking, at("2026-11-29T13:00:00Z"));
    assert.equal(sunday.open, false);
    assert.deepEqual(sunday.opensAt, at("2026-11-30T12:50:00Z"));
  });

  it("a lesson at midnight opens the evening before", () => {
    const midnight = { weekday: 2, start: 0, minutes: 30, timeZone: "UTC" };
    // Monday 23:55 UTC: Tuesday's 00:00 lesson is open
    assert.equal(lessonWindow(midnight, at("2026-11-30T23:55:00Z")).open, true);
    // Tuesday 00:20: still open
    assert.equal(lessonWindow(midnight, at("2026-12-01T00:20:00Z")).open, true);
  });
});
