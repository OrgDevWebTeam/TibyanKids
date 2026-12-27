// Weekly times for teacher hours and bookings (BE-08)
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  toMinute,
  toClock,
  overlaps,
  fitsIn,
} from "../../../src/features/teaching/services/weeklyTime.js";

const w = (weekday, start, end) => ({ weekday, start: toMinute(start), end: toMinute(end) });

describe("weekly times (BE-08)", () => {
  it("turns HH:MM into minutes and back", () => {
    assert.equal(toMinute("09:30"), 570);
    assert.equal(toMinute("24:00"), 1440);
    assert.equal(toClock(570), "09:30");
    assert.equal(toClock(0), "00:00");
  });

  it("finds overlapping windows in either order, and only on the same day", () => {
    assert.ok(overlaps(w(1, "09:00", "11:00"), w(1, "10:00", "12:00")));
    assert.ok(overlaps(w(1, "10:00", "12:00"), w(1, "09:00", "11:00")));
    assert.ok(overlaps(w(1, "09:00", "12:00"), w(1, "10:00", "11:00")));
    // Touching is not overlapping
    assert.ok(!overlaps(w(1, "09:00", "10:00"), w(1, "10:00", "11:00")));
    assert.ok(!overlaps(w(1, "09:00", "11:00"), w(2, "10:00", "12:00")));
  });

  it("a lesson fits only when it starts and ends inside one window", () => {
    const windows = [w(1, "15:00", "16:15")];
    const slot = (start) => ({ weekday: 1, start: toMinute(start), minutes: 30 });
    assert.ok(fitsIn(windows, slot("15:00")));
    assert.ok(fitsIn(windows, slot("15:45")));
    assert.ok(!fitsIn(windows, slot("16:00"))); // ends at 16:30
    assert.ok(!fitsIn(windows, slot("14:45")));
    assert.ok(!fitsIn(windows, { weekday: 2, start: toMinute("15:00"), minutes: 30 }));
  });
});
