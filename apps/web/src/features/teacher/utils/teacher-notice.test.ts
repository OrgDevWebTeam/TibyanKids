import { describe, expect, it } from "vitest";
import { noticeTarget, teacherNotice, toTeacherNotification } from "./teacher-notice";

// The teacher's notifications (Figma "Teacher dashboard", 9 · Notifications).

const t = {
  starting: "Your session starts soon",
  startingNamed: "Your session with {child} starts soon",
  started: "Your session has started",
  startedNamed: "Your session with {child} has started",
  recording: "New recording to review",
  reply: "New reply from a parent",
  replyNamed: "New reply from {child}’s parent",
  replyDetail: "{child}’s parent replied to your note.",
  booked: "New booking",
  tomorrow: "Session tomorrow",
  cancelled: "Booking cancelled",
};
const names = new Map([["c1", "Layla"]]);
const notice = (type: string, en: string, more: object = {}) =>
  ({ type, title: { en, ar: en }, childId: "c1", ...more }) as Parameters<typeof teacherNotice>[0];

describe("teacherNotice", () => {
  it("says when the session has started, and offers Join", () => {
    expect(teacherNotice(notice("lesson_started", "x"), "en", t, names)).toEqual({
      kind: "started",
      heading: "Your session with Layla has started",
      join: true,
    });
  });

  it("takes the heading from the kind and keeps the API's sentence as the detail", () => {
    expect(
      teacherNotice(notice("lesson_booked", "Omar: new weekly lesson."), "en", t, names),
    ).toEqual({
      kind: "booked",
      heading: "New booking",
      details: "Omar: new weekly lesson.",
      join: false,
    });
    expect(teacherNotice(notice("recitation_to_review", "x"), "en", t, names).heading).toBe(
      "New recording to review",
    );
  });

  it("names the child in a starting lesson and a parent's reply", () => {
    expect(teacherNotice(notice("lesson_starting", "x"), "en", t, names)).toEqual({
      kind: "starting",
      heading: "Your session with Layla starts soon",
      join: true,
    });
    expect(teacherNotice(notice("parent_message", "x"), "en", t, names)).toMatchObject({
      heading: "New reply from Layla’s parent",
      details: "Layla’s parent replied to your note.",
    });
  });

  it("does not name a child who is no longer assigned", () => {
    const gone = { childId: "c9" };
    expect(teacherNotice(notice("lesson_starting", "x", gone), "en", t, names).heading).toBe(
      "Your session starts soon",
    );
    expect(teacherNotice(notice("parent_message", "Hi", gone), "en", t, names)).toMatchObject({
      heading: "New reply from a parent",
      details: "Hi",
    });
  });

  it("keeps the API's sentence for a group session and any other kind", () => {
    const group = { childId: undefined, groupSessionId: "g1" };
    expect(
      teacherNotice(
        notice("lesson_starting", "Your group session starts soon.", group),
        "en",
        t,
        names,
      ),
    ).toEqual({ kind: "starting", heading: "Your group session starts soon.", join: true });
    expect(teacherNotice(notice("content_approved", "Approved"), "en", t, names)).toEqual({
      kind: "other",
      heading: "Approved",
      join: false,
    });
  });
});

describe("the line under the title", () => {
  it("is the API's line where it wrote one, in the page's language", () => {
    const details = { en: "Omar’s parent booked Mon 7 Dec, 10:00 AM.", ar: "حجز ولي أمر عمر" };
    expect(
      teacherNotice(
        notice("lesson_booked", "Omar: new weekly lesson.", { details }),
        "ar",
        t,
        names,
      ).details,
    ).toBe("حجز ولي أمر عمر");
    expect(
      teacherNotice(
        notice("lesson_starting", "x", { details: { en: "Revise Al-Fil", ar: "Revise Al-Fil" } }),
        "en",
        t,
        names,
      ),
    ).toEqual({
      kind: "starting",
      heading: "Your session with Layla starts soon",
      details: "Revise Al-Fil",
      join: true,
    });
  });
});

describe("toTeacherNotification", () => {
  it("keeps the line, and leaves out what the API sent empty", () => {
    const base = {
      id: "n1",
      type: "lesson_tomorrow" as const,
      title: { en: "Tomorrow", ar: "غدًا" },
      read: false,
      createdAt: "2026-12-16T09:00:00.000Z",
    };
    expect(
      toTeacherNotification({
        ...base,
        childId: null,
        details: { en: "Yusuf · Fri 4 Dec, 5:00 PM.", ar: "يوسف" },
      }),
    ).toEqual({ ...base, details: { en: "Yusuf · Fri 4 Dec, 5:00 PM.", ar: "يوسف" } });
    expect(toTeacherNotification({ ...base, childId: "c1", details: null })).toEqual({
      ...base,
      childId: "c1",
    });
  });
});

describe("noticeTarget", () => {
  it("opens the page each kind is about", () => {
    expect(noticeTarget("recording")).toBe("reviews");
    expect(noticeTarget("reply")).toBe("sessions/past");
    expect(noticeTarget("booked")).toBe("sessions");
    expect(noticeTarget("other")).toBeUndefined();
  });
});
