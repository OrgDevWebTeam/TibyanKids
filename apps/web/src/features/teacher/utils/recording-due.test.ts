import { describe, expect, it } from "vitest";
import { type PastGroupSession, type TeacherGroupSession } from "@/features/teacher/api/group-api";
import { type TeacherBooking } from "@/features/teacher/api/bookings-api";
import { recordingDue } from "./recording-due";

const at = (clock: string) => `2026-12-03T${clock}:00.000Z`;
const ms = (clock: string) => Date.parse(at(clock));
const past = (id: string, end: string, needsRecording = true) =>
  ({ id, startsAt: at("08:00"), endsAt: at(end), needsRecording }) as PastGroupSession;
const group = (start: string, end: string) =>
  ({ startsAt: at(start), endsAt: at(end) }) as TeacherGroupSession;
const booking = (start: string, end: string, approval: "accepted" | "pending" = "accepted") =>
  ({ approval, nextLesson: { startsAt: at(start), endsAt: at(end) } }) as TeacherBooking;

describe("recordingDue", () => {
  it("lists the sessions without a recording, the oldest first", () => {
    const sessions = [past("b", "10:00"), past("done", "09:30", false), past("a", "09:00")];
    expect(recordingDue(sessions, [], [], ms("12:00"))).toEqual({
      due: ["a", "b"],
      lessonSoon: false,
    });
  });

  it("leaves the teacher alone from 15 minutes before a lesson until it ends", () => {
    const soon = (clock: string) =>
      recordingDue([], [group("14:00", "14:45")], [], ms(clock)).lessonSoon;
    expect(["13:44", "13:45", "14:44", "14:45"].map(soon)).toEqual([false, true, true, false]);
    expect(recordingDue([], [], [booking("14:00", "14:45")], ms("14:00")).lessonSoon).toBe(true);
  });

  it("does not count a request the teacher has not accepted", () => {
    const check = recordingDue([], [], [booking("14:00", "14:45", "pending")], ms("14:00"));
    expect(check).toEqual({ due: [], lessonSoon: false });
  });

  it("says when to look again: when the next lesson opens, or the one that is on ends", () => {
    const lessons = [group("14:00", "14:45"), group("16:00", "16:45")];
    expect(recordingDue([], lessons, [], ms("12:00")).nextChange).toBe(ms("13:45"));
    expect(recordingDue([], lessons, [], ms("14:10")).nextChange).toBe(ms("14:45"));
  });
});
