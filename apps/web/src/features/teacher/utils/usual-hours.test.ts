import { describe, expect, it } from "vitest";
import { cellOf } from "./teacher-week";
import {
  applyUsualHours,
  keepOrder,
  meetCode,
  meetText,
  toChoices,
  toMeetUrl,
  usualHoursOf,
} from "./usual-hours";

describe("usualHoursOf", () => {
  it("has none without saved hours", () => {
    expect(usualHoursOf([])).toBeNull();
  });

  it("reads the range most days share, with those days Monday first", () => {
    const usual = usualHoursOf([
      { weekday: 0, start: "16:00", end: "19:00" },
      { weekday: 1, start: "16:00", end: "19:00" },
      { weekday: 3, start: "16:00", end: "19:00" },
      { weekday: 6, start: "09:00", end: "12:00" },
    ]);
    expect(usual).toEqual({ from: 16 * 60, to: 19 * 60, days: [1, 3, 0] });
  });

  it("takes the earlier range when two share as many days", () => {
    const usual = usualHoursOf([
      { weekday: 2, start: "16:00", end: "18:00" },
      { weekday: 5, start: "09:00", end: "11:00" },
    ]);
    expect(usual).toEqual({ from: 9 * 60, to: 11 * 60, days: [5] });
  });
});

describe("toChoices and keepOrder", () => {
  it("offers only end times after the start", () => {
    expect(toChoices(22 * 60)).toEqual([23 * 60, 24 * 60]);
  });

  it("moves the end one hour past a start that passed it", () => {
    expect(keepOrder(10 * 60, 12 * 60)).toBe(12 * 60);
    expect(keepOrder(13 * 60, 12 * 60)).toBe(14 * 60);
    expect(keepOrder(23 * 60, 23 * 60)).toBe(24 * 60);
  });
});

describe("applyUsualHours", () => {
  const lesson = { id: "b1" };

  it("turns the range on for the chosen days and the rest of those days off", () => {
    const edited = new Set([cellOf(1, 8), cellOf(2, 8)]);
    const { cells, outside } = applyUsualHours(edited, new Map(), {
      from: 9 * 60,
      to: 11 * 60,
      days: [1],
    });
    expect([...cells].sort()).toEqual([cellOf(1, 9), cellOf(1, 10), cellOf(2, 8)].sort());
    expect(outside).toEqual([]);
  });

  it("keeps a booked hour outside the range and names its lesson once", () => {
    const edited = new Set([cellOf(6, 16)]);
    const booked = new Map([[cellOf(6, 16), lesson]]);
    const { cells, outside } = applyUsualHours(edited, booked, {
      from: 9 * 60,
      to: 12 * 60,
      days: [6],
    });
    expect(cells.has(cellOf(6, 16))).toBe(true);
    expect(cells.has(cellOf(6, 9))).toBe(true);
    expect(outside).toEqual([lesson]);
  });

  it("asks nothing about a booked hour inside the range", () => {
    const booked = new Map([[cellOf(6, 10), lesson]]);
    const { outside } = applyUsualHours(new Set(), booked, {
      from: 9 * 60,
      to: 12 * 60,
      days: [6],
    });
    expect(outside).toEqual([]);
  });
});

describe("toMeetUrl", () => {
  it("takes a Google Meet link with or without https://", () => {
    const url = "https://meet.google.com/abc-defg-hij";
    expect(toMeetUrl("meet.google.com/abc-defg-hij")).toBe(url);
    expect(toMeetUrl(" https://meet.google.com/ABC-DEFG-HIJ/ ")).toBe(url);
    expect(toMeetUrl("http://meet.google.com/abc-defg-hij")).toBe(url);
  });

  it("refuses anything else", () => {
    expect(toMeetUrl("")).toBeNull();
    expect(toMeetUrl("zoom.us/j/84512036")).toBeNull();
    expect(toMeetUrl("meet.google.com/abc-defg")).toBeNull();
    expect(toMeetUrl("meet.google.com.evil.test/abc-defg-hij")).toBeNull();
    expect(toMeetUrl("https://meet.google.com/abc-defg-hij?x=1")).toBeNull();
  });

  it("shows a saved link as typed, and its code", () => {
    expect(meetText("https://meet.google.com/abc-defg-hij")).toBe("meet.google.com/abc-defg-hij");
    expect(meetCode("https://meet.google.com/abc-defg-hij")).toBe("abc-defg-hij");
  });
});
