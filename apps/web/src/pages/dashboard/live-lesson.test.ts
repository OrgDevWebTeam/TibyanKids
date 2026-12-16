import { describe, expect, it } from "vitest";
import { type Booking } from "@/features/sessions/sessions-api";
import { type LiveLesson, isLive, minutesLeft } from "./live-lesson";

const booking: Booking = {
  id: "b1",
  teacherId: "t1",
  childId: "c1",
  weekday: 4,
  start: "17:00",
  end: "17:30",
  minutes: 30,
  timeZone: "Asia/Amman",
  hasMeetingLink: true,
  nextLesson: {
    date: "2026-12-17",
    startsAt: "2026-12-17T14:00:00.000Z",
    endsAt: "2026-12-17T14:30:00.000Z",
    topic: null,
  },
};
const lesson: LiveLesson = { booking, familyTimeZone: "Asia/Amman" };
const REMINDED = "2026-12-17T13:45:10.000Z";
const at = (time: string) => new Date(`2026-12-17T${time}Z`);

describe("isLive", () => {
  it("is live from the reminder until the lesson ends", () => {
    expect(isLive(lesson, REMINDED, at("13:46:00"))).toBe(true);
    expect(isLive(lesson, REMINDED, at("14:29:00"))).toBe(true);
    expect(isLive(lesson, REMINDED, at("14:30:00"))).toBe(false);
  });

  it("is not live for last week's reminder, or with no next lesson", () => {
    expect(isLive(lesson, "2026-12-10T13:45:10.000Z", at("13:46:00"))).toBe(false);
    const ended = { ...lesson, booking: { ...booking, nextLesson: null } };
    expect(isLive(ended, REMINDED, at("13:46:00"))).toBe(false);
  });
});

describe("minutesLeft", () => {
  it("counts whole minutes up, then stays at 0 once the lesson has started", () => {
    expect(minutesLeft(lesson, at("13:45:30"))).toBe(15);
    expect(minutesLeft(lesson, at("13:59:30"))).toBe(1);
    expect(minutesLeft(lesson, at("14:05:00"))).toBe(0);
  });
});
