import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addDays, dayOf, dayRange, isTimeZone, startOfDay } from "../../src/summaries/days.js";

describe("days in a time zone (daily summary)", () => {
  it("gives the day of an instant where the family lives", () => {
    const instant = new Date("2026-12-01T22:30:00Z");
    assert.equal(dayOf(instant, "UTC"), "2026-12-01");
    // Amman is 3 hours ahead: already the next day there
    assert.equal(dayOf(instant, "Asia/Amman"), "2026-12-02");
    assert.equal(dayOf(instant, "America/New_York"), "2026-12-01");
  });

  it("adds days across months and years", () => {
    assert.equal(addDays("2026-12-31", 1), "2027-01-01");
    assert.equal(addDays("2026-03-01", -1), "2026-02-28");
    assert.equal(addDays("2028-03-01", -1), "2028-02-29");
  });

  it("finds when a day starts", () => {
    assert.equal(startOfDay("2026-12-02", "UTC").toISOString(), "2026-12-02T00:00:00.000Z");
    assert.equal(startOfDay("2026-12-02", "Asia/Amman").toISOString(), "2026-12-01T21:00:00.000Z");
  });

  it("handles the days the clocks change", () => {
    // New York: clocks go forward on 2026-03-08 (a 23-hour day) and back on 2026-11-01 (25 hours)
    const spring = dayRange("2026-03-08", "America/New_York");
    assert.equal(spring.from.toISOString(), "2026-03-08T05:00:00.000Z");
    assert.equal((spring.to - spring.from) / 3600000, 23);

    const autumn = dayRange("2026-11-01", "America/New_York");
    assert.equal(autumn.from.toISOString(), "2026-11-01T04:00:00.000Z");
    assert.equal((autumn.to - autumn.from) / 3600000, 25);
  });

  it("knows real time zone names", () => {
    assert.equal(isTimeZone("Asia/Amman"), true);
    assert.equal(isTimeZone("UTC"), true);
    assert.equal(isTimeZone("Mars/Olympus"), false);
  });
});
