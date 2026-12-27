import { describe, expect, it } from "vitest";
import { childLessonNow } from "./child-lesson";
import { type Booking } from "@/shared/api/sessions-api";

const lesson = (id: string, startsAt: string, endsAt: string): Booking => ({
  id,
  teacherId: "t1",
  childId: "c1",
  weekday: 4,
  start: "17:00",
  end: "17:30",
  minutes: 30,
  timeZone: "Asia/Amman",
  hasMeetingLink: true,
  nextLesson: { date: "2026-12-17", startsAt, endsAt, topic: null },
});
const FIVE = lesson("b1", "2026-12-17T14:00:00.000Z", "2026-12-17T14:30:00.000Z");
const at = (time: string) => new Date(`2026-12-17T${time}Z`);

describe("childLessonNow", () => {
  it("reminds from exactly 15 minutes before the lesson until it ends", () => {
    expect(childLessonNow([FIVE], at("13:44:59"))).toBeUndefined();
    expect(childLessonNow([FIVE], at("13:45:00"))?.minutesLeft).toBe(15);
    expect(childLessonNow([FIVE], at("13:59:30"))?.minutesLeft).toBe(1);
    expect(childLessonNow([FIVE], at("14:10:00"))?.minutesLeft).toBe(0);
    expect(childLessonNow([FIVE], at("14:30:00"))).toBeUndefined();
  });

  it("takes the soonest lesson, and none without a next one", () => {
    const later = lesson("b2", "2026-12-17T14:05:00.000Z", "2026-12-17T14:35:00.000Z");
    expect(childLessonNow([later, FIVE], at("13:55:00"))?.booking.id).toBe("b1");
    expect(childLessonNow([{ ...FIVE, nextLesson: null }], at("13:55:00"))).toBeUndefined();
  });
});
