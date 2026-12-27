// When a lesson's room is open (BE-09), with a fixed clock
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { lessonWindow, sessionWindow } from "../../../src/features/teaching/services/lessonRoom.js";

// Monday 30 November 2026, 16:00 in Amman is 13:00 UTC
const booking = { weekday: 1, start: 16 * 60, minutes: 30, timeZone: "Asia/Amman" };
const at = (iso) => new Date(iso);

describe("the lesson window (BE-09)", () => {
  it("opens 15 minutes early and closes when the lesson ends, in the booking's time zone", () => {
    assert.equal(lessonWindow(booking, at("2026-11-30T12:44:59Z")).open, false);
    const opening = lessonWindow(booking, at("2026-11-30T12:45:00Z"));
    assert.equal(opening.open, true);
    assert.deepEqual(opening.startsAt, at("2026-11-30T13:00:00Z"));
    assert.deepEqual(opening.closesAt, at("2026-11-30T13:30:00Z"));
    assert.equal(lessonWindow(booking, at("2026-11-30T13:29:59Z")).open, true);
  });

  it("after the lesson, points to next week's", () => {
    const later = lessonWindow(booking, at("2026-11-30T13:30:00Z"));
    assert.equal(later.open, false);
    assert.deepEqual(later.opensAt, at("2026-12-07T12:45:00Z"));
  });

  it("on another day, points to the next lesson day", () => {
    const sunday = lessonWindow(booking, at("2026-11-29T13:00:00Z"));
    assert.equal(sunday.open, false);
    assert.deepEqual(sunday.opensAt, at("2026-11-30T12:45:00Z"));
  });

  it("leaves out the dates that were cancelled on their own", () => {
    const skipped = ["2026-11-30", "2026-12-07"].map((date) => ({ date }));
    const next = lessonWindow({ ...booking, skipped }, at("2026-11-30T13:00:00Z"));
    assert.deepEqual([next.open, next.date], [false, "2026-12-14"]);
  });

  it("a lesson at midnight opens the evening before", () => {
    const midnight = { weekday: 2, start: 0, minutes: 30, timeZone: "UTC" };
    // Monday 23:55 UTC: Tuesday's 00:00 lesson is open
    assert.equal(lessonWindow(midnight, at("2026-11-30T23:55:00Z")).open, true);
    // Tuesday 00:20: still open
    assert.equal(lessonWindow(midnight, at("2026-12-01T00:20:00Z")).open, true);
  });

  it("a group session has one window, and none once it is over", () => {
    const session = { startsAt: at("2026-12-05T10:00:00Z"), minutes: 45 };
    assert.equal(sessionWindow(session, at("2026-12-05T09:44:59Z")).open, false);
    assert.equal(sessionWindow(session, at("2026-12-05T09:45:00Z")).open, true);
    assert.equal(sessionWindow(session, at("2026-12-05T10:44:59Z")).open, true);
    assert.equal(sessionWindow(session, at("2026-12-05T10:45:00Z")), null);
  });
});
