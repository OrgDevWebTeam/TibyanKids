// The soonest weekly slot a child could book with a teacher (FE-08), with a fixed clock.
// Amman is UTC+3 all year.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { freeSlots, nextFreeSlot } from "../../../src/features/teaching/services/nextFreeSlot.js";

// Monday 15:00-17:00 and Wednesday 10:00-11:00 in Amman, 30-minute lessons
const MONDAY = { weekday: 1, start: 15 * 60, end: 17 * 60 };
const WEDNESDAY = { weekday: 3, start: 10 * 60, end: 11 * 60 };
const base = { windows: [MONDAY, WEDNESDAY], timeZone: "Asia/Amman", minutes: 30, taken: [] };
// Friday 11 December 2026, 12:00 in Amman
const FRIDAY = new Date("2026-12-11T09:00:00Z");
const takenOn = (weekday, ...starts) => starts.map((start) => ({ weekday, start }));
const when = (slot) => slot && `${slot.date} ${slot.start}`;

describe("the next free slot", () => {
  it("is the first slot of the teacher's next working day", () => {
    const slot = nextFreeSlot({ ...base, now: FRIDAY });
    assert.deepEqual(slot, {
      weekday: 1,
      start: "15:00",
      date: "2026-12-14",
      startsAt: new Date("2026-12-14T12:00:00Z"),
    });
  });

  it("skips the times already taken", () => {
    const one = nextFreeSlot({ ...base, taken: takenOn(1, 900), now: FRIDAY });
    assert.equal(when(one), "2026-12-14 15:30");
    const allMonday = takenOn(1, 900, 930, 960, 990);
    assert.equal(
      when(nextFreeSlot({ ...base, taken: allMonday, now: FRIDAY })),
      "2026-12-16 10:00",
    );
  });

  it("skips a slot that has already started today", () => {
    // Monday 16:10 in Amman: the 16:00 lesson has started
    const now = new Date("2026-12-14T13:10:00Z");
    assert.equal(when(nextFreeSlot({ ...base, now })), "2026-12-14 16:30");
  });

  it("goes to next week when today's slots have passed", () => {
    // Monday 17:45 in Amman, and the teacher only works on Mondays
    const now = new Date("2026-12-14T14:45:00Z");
    assert.equal(when(nextFreeSlot({ ...base, windows: [MONDAY], now })), "2026-12-21 15:00");
  });

  it("starts lessons on a multiple of their length, fully inside the hours", () => {
    // 15:15-17:00: 15:00 is outside, so 15:30 is the first; 16:30-17:00 still fits
    const windows = [{ weekday: 1, start: 15 * 60 + 15, end: 17 * 60 }];
    assert.equal(when(nextFreeSlot({ ...base, windows, now: FRIDAY })), "2026-12-14 15:30");
    // 15:00-15:20 is too short for a 30-minute lesson
    const short = [{ weekday: 1, start: 15 * 60, end: 15 * 60 + 20 }];
    assert.equal(nextFreeSlot({ ...base, windows: short, now: FRIDAY }), null);
  });

  it("is null without hours, or when everything is taken", () => {
    assert.equal(nextFreeSlot({ ...base, windows: [], now: FRIDAY }), null);
    const everything = [...takenOn(1, 900, 930, 960, 990), ...takenOn(3, 600, 630)];
    assert.equal(nextFreeSlot({ ...base, taken: everything, now: FRIDAY }), null);
  });
});

describe("every free slot", () => {
  it("comes once, soonest first, without the taken ones", () => {
    const slots = freeSlots({ ...base, taken: takenOn(1, 930), now: FRIDAY });
    assert.deepEqual(slots.map(when), [
      "2026-12-14 15:00",
      "2026-12-14 16:00",
      "2026-12-14 16:30",
      "2026-12-16 10:00",
      "2026-12-16 10:30",
    ]);
  });

  it("gives today's slots that have started their date next week", () => {
    // Monday 16:10 in Amman
    const now = new Date("2026-12-14T13:10:00Z");
    assert.deepEqual(freeSlots({ ...base, windows: [MONDAY], now }).map(when), [
      "2026-12-14 16:30",
      "2026-12-21 15:00",
      "2026-12-21 15:30",
      "2026-12-21 16:00",
    ]);
  });
});
