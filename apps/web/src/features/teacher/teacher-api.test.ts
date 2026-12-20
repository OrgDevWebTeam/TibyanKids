import { describe, expect, it } from "vitest";
import { type ApiError } from "@/lib/api/client";
import {
  toDashboard,
  toDecideResult,
  toRepeatLessonResult,
  toAnswerResult,
  toMeetingLinkResult,
  toNote,
  toPastLesson,
  toSaveResult,
  toSettings,
  toNoteCount,
  waitingCount,
} from "./teacher-api";

const failure = (error: ApiError) => ({ ok: false as const, error });

const apiBooking = {
  id: "b1",
  teacherId: "t1",
  childId: "c1",
  weekday: 3 as const,
  start: "17:00",
  end: "17:30",
  minutes: 30,
  timeZone: "Asia/Amman",
  status: "active",
};

describe("toSaveResult", () => {
  it("keeps the saved hours", () => {
    const availability = {
      timeZone: "Asia/Amman",
      windows: [{ weekday: 1 as const, start: "09:00", end: "11:00" }],
    };
    expect(toSaveResult({ ok: true, data: availability })).toEqual({
      status: "saved",
      availability,
    });
  });

  it("names the weekly lessons that would fall outside the new hours (409)", () => {
    const result = toSaveResult(
      failure({ kind: "conflict", status: 409, body: { status: "fail", bookings: [apiBooking] } }),
    );
    expect(result.status).toBe("lessons-outside");
    if (result.status !== "lessons-outside") return;
    expect(result.bookings).toEqual([
      {
        id: "b1",
        teacherId: "t1",
        childId: "c1",
        weekday: 3,
        start: "17:00",
        end: "17:30",
        minutes: 30,
        timeZone: "Asia/Amman",
        topic: null,
        topics: [],
        nextLesson: null,
        subject: null,
        biggestGap: null,
        levels: { quran: null, arabic: null },
        meetingUrl: null,
        approval: "accepted",
        title: null,
        acceptNote: null,
        parentNote: null,
        startsOn: null,
        outsideHours: false,
      },
    ]);
  });

  it("treats any other failure as one to retry", () => {
    expect(toSaveResult(failure({ kind: "conflict", status: 409 }))).toEqual({ status: "failed" });
    expect(toSaveResult(failure({ kind: "invalid", status: 400 }))).toEqual({ status: "failed" });
    expect(toSaveResult(failure({ kind: "network" }))).toEqual({ status: "failed" });
  });
});

describe("toMeetingLinkResult", () => {
  const url = "https://meet.google.com/abc-defg-hij";

  it("keeps the saved link", () => {
    expect(
      toMeetingLinkResult({ ok: true, data: { booking: { ...apiBooking, meetingUrl: url } } }),
    ).toEqual({ status: "saved", meetingUrl: url });
  });

  it("tells a link another session uses (409) apart from a failure", () => {
    expect(toMeetingLinkResult(failure({ kind: "conflict", status: 409 }))).toEqual({
      status: "taken",
    });
    expect(toMeetingLinkResult(failure({ kind: "invalid", status: 400 }))).toEqual({
      status: "failed",
    });
    expect(toMeetingLinkResult(failure({ kind: "network" }))).toEqual({ status: "failed" });
  });
});

describe("toRepeatLessonResult", () => {
  it("reads the teacher's ask, and why the API refused it", () => {
    expect(toRepeatLessonResult({ ok: true, data: {} })).toBe("asked");
    const refused = (code: string) =>
      toRepeatLessonResult(failure({ kind: "conflict", status: 409, code }));
    expect(refused("lesson_open")).toBe("lesson-open");
    expect(refused("no_lesson")).toBe("no-lesson");
    expect(toRepeatLessonResult(failure({ kind: "network" }))).toBe("failed");
  });
});

describe("toDecideResult", () => {
  it("reads a decision the API took", () => {
    expect(toDecideResult({ ok: true, data: {} })).toBe("sent");
  });

  it("tells a note someone already closed apart from a failure", () => {
    expect(toDecideResult(failure({ kind: "conflict", status: 409 }))).toBe("already-closed");
    expect(toDecideResult(failure({ kind: "not-found", status: 404 }))).toBe("failed");
    expect(toDecideResult(failure({ kind: "network" }))).toBe("failed");
  });
});

describe("toNote", () => {
  const apiNote = {
    id: "n1",
    childId: "c1",
    sessionId: "s1",
    source: "uncertain_ayah" as const,
    surah: 112,
    ayah: 3,
    attemptId: "a1",
    aiDecision: "uncertain",
    status: "open" as const,
    decision: null,
    errors: [],
    decisions: ["correct" as const, "needs_practice" as const, "poor_audio" as const],
    decidedAt: null,
    createdAt: "2026-12-03T13:12:00.000Z",
    child: { id: "c1", name: "Layla", nickname: null, ageBand: "6-8", quranLevel: null },
  };

  it("keeps only what the screens use, and drops empty values", () => {
    expect(toNote(apiNote)).toEqual({
      id: "n1",
      childId: "c1",
      source: "uncertain_ayah",
      surah: 112,
      ayah: 3,
      status: "open",
      decisions: ["correct", "needs_practice", "poor_audio"],
      hasRecording: true,
      createdAt: "2026-12-03T13:12:00.000Z",
      child: { id: "c1", name: "Layla" },
    });
  });

  it("knows a session cut short has no recording, and keeps a decision", () => {
    const note = toNote({
      ...apiNote,
      source: "incomplete_session",
      attemptId: null,
      status: "closed",
      decision: "noted",
      decidedAt: "2026-12-03T14:00:00.000Z",
      child: { id: "c1", name: "Layla", nickname: "Lulu" },
    });
    expect(note).toMatchObject({
      hasRecording: false,
      decision: "noted",
      decidedAt: "2026-12-03T14:00:00.000Z",
      child: { nickname: "Lulu" },
    });
  });
});

describe("toPastLesson", () => {
  const lesson = {
    bookingId: "b1",
    date: "2026-12-02",
    start: "17:00",
    end: "17:30",
    startsAt: "2026-12-02T14:00:00.000Z",
    endsAt: "2026-12-02T14:30:00.000Z",
    joined: { teacher: true, child: false },
  };

  it("keeps the day, the hours and the child's few fields", () => {
    expect(toPastLesson({ ...lesson, child: { id: "c1", name: "Layla", nickname: null } })).toEqual(
      {
        bookingId: "b1",
        date: "2026-12-02",
        start: "17:00",
        end: "17:30",
        topic: null,
        subject: null,
        note: null,
        newReply: false,
        recording: null,
        child: { id: "c1", name: "Layla" },
      },
    );
  });

  it("keeps the title and the note, with the parent's reply and whether it is new", () => {
    const note = {
      id: "n1",
      text: "Great work",
      createdAt: "2026-12-02T15:00:00.000Z",
      reply: { text: "Thank you", createdAt: "2026-12-02T18:00:00.000Z" },
      replyReadAt: null,
    };
    expect(toPastLesson({ ...lesson, topic: "Al-Ikhlas", subject: "quran", note })).toMatchObject({
      topic: "Al-Ikhlas",
      subject: "quran",
      note,
      newReply: true,
    });
    const read = { ...note, replyReadAt: "2026-12-03T08:00:00.000Z" };
    expect(toPastLesson({ ...lesson, note: read }).newReply).toBe(false);
    expect(toPastLesson({ ...lesson, note: { ...note, reply: null } }).newReply).toBe(false);
  });

  it("leaves the child out when the API has none", () => {
    expect(toPastLesson({ ...lesson, child: null })).not.toHaveProperty("child");
  });
});

describe("toSettings", () => {
  it("keeps the language and the time zone only", () => {
    const settings = { locale: "en" as const, timeZone: "Asia/Amman", theme: "dark" };
    expect(toSettings(settings)).toEqual({ locale: "en", timeZone: "Asia/Amman" });
  });
});

describe("waitingCount", () => {
  it("counts the recordings the teacher listens to, not samples or sessions cut short", () => {
    expect(
      waitingCount({ uncertain_ayah: 2, retry_limit: 1, review_sample: 4, incomplete_session: 1 }),
    ).toBe(3);
    expect(waitingCount({})).toBe(0);
  });
});

describe("toNoteCount", () => {
  it("counts the notes with nothing to listen to: unclear audio and sessions cut short", () => {
    const open = { uncertain_ayah: 2, unclear_audio: 1, review_sample: 4, incomplete_session: 2 };
    expect(toNoteCount(open)).toBe(3);
    expect(toNoteCount({})).toBe(0);
  });
});

describe("toDashboard", () => {
  const child = { id: "c1", name: "Layla", nickname: null, ageBand: "6-8", quranLevel: 1 };
  const api = {
    timeZone: "Asia/Amman",
    today: "2026-12-03",
    counts: {
      sessionsToday: 1,
      sessionsThisWeek: 2,
      recitations: 3,
      newReplies: 2,
      openMinutes: 1080,
      students: 6,
    },
    sessions: [
      {
        kind: "one_to_one" as const,
        id: "b1",
        date: "2026-12-03",
        start: "17:00",
        end: "17:30",
        startsAt: "2026-12-03T14:00:00.000Z",
        topic: null,
        child,
      },
      {
        kind: "group" as const,
        id: "g1",
        date: "2026-12-04",
        start: "16:00",
        end: "16:30",
        topic: "Tajweed circle",
        child: null,
      },
    ],
    recitations: [
      {
        id: "n1",
        source: "uncertain_ayah" as const,
        surah: 112,
        ayah: 3,
        createdAt: "2026-12-03T13:12:00.000Z",
        child,
      },
    ],
    replies: [
      {
        child,
        unread: 1,
        message: {
          id: "m1",
          text: "",
          voice: { available: true },
          createdAt: "2026-12-02T16:02:00Z",
        },
      },
    ],
  };

  it("keeps only what the dashboard shows, and the child's name", () => {
    const dashboard = toDashboard(api);
    expect(dashboard.counts).toEqual(api.counts);
    expect(dashboard.sessions[0]).toEqual({
      kind: "one_to_one",
      id: "b1",
      date: "2026-12-03",
      start: "17:00",
      end: "17:30",
      topic: null,
      child: { id: "c1", name: "Layla" },
    });
    // A group session has no child
    expect("child" in dashboard.sessions[1]!).toBe(false);
    expect(dashboard.recitations[0]?.child).toEqual({ id: "c1", name: "Layla" });
    expect(dashboard.replies[0]).toEqual({
      child: { id: "c1", name: "Layla" },
      unread: 1,
      text: "",
      hasVoice: true,
      createdAt: "2026-12-02T16:02:00Z",
    });
  });
});

describe("toAnswerResult", () => {
  it("reads accepting or declining a request", () => {
    expect(toAnswerResult({ ok: true, data: {} })).toEqual({ status: "done" });
    expect(toAnswerResult(failure({ kind: "conflict", status: 409 }))).toEqual({
      status: "link-taken",
    });
    expect(toAnswerResult(failure({ kind: "not-found", status: 404 }))).toEqual({
      status: "gone",
    });
    expect(toAnswerResult(failure({ kind: "network" }))).toEqual({ status: "failed" });
  });
});
