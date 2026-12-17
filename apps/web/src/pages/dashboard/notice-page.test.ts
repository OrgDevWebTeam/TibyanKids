import { describe, expect, it } from "vitest";
import { type ParentNotification } from "@/features/notifications/notifications-api";
import { noticePage, noticeState } from "./notice-page";

const notice = (type: ParentNotification["type"]): ParentNotification => ({
  id: "n1",
  type,
  title: { en: "Title", ar: "عنوان" },
  childId: "c1",
  read: false,
  createdAt: "2026-12-07T06:00:00.000Z",
});

describe("noticePage", () => {
  const kids = [{ id: "c1" }];

  it("opens the notice's page on its child", () => {
    const page = (type: ParentNotification["type"]) => noticePage("en", notice(type), kids);
    expect(page("daily_summary")).toBe("/en/dashboard?child=c1");
    expect(page("weekly_insight")).toBe("/en/dashboard/weekly?child=c1");
    expect(page("quran_session_incomplete")).toBe("/en/dashboard/quran?child=c1");
    expect(page("lesson_starting")).toBe("/en/dashboard/sessions?child=c1");
    expect(page("lesson_cancelled")).toBe("/en/dashboard/sessions?child=c1");
    expect(page("session_note")).toBe("/en/dashboard/sessions/past?child=c1");
    expect(page("task_done")).toBe("/en/dashboard/tasks?child=c1");
    expect(page("task_reminder")).toBe("/en/dashboard/tasks?child=c1");
    expect(page("teacher_message")).toBeUndefined();
  });

  it("opens the parent's reports for an answer to one, which is about no child", () => {
    const answer = { ...notice("report_resolved"), childId: undefined };
    expect(noticePage("ar", answer, kids)).toBe("/ar/dashboard/report");
  });

  it("leads a teacher's notice to its note", () => {
    expect(noticeState({ ...notice("session_note"), noteId: "s1" })).toEqual({
      noteId: "s1",
      reply: false,
    });
    expect(noticeState(notice("weekly_insight"))).toBeUndefined();
  });

  it("leads a finished task's notice to its task", () => {
    expect(noticeState({ ...notice("task_done"), assignmentId: "a1" })).toEqual({
      assignmentId: "a1",
    });
    expect(noticeState(notice("task_reminder"))).toBeUndefined();
  });

  it("opens nothing for a child no longer in the list", () => {
    expect(noticePage("en", notice("weekly_insight"), [])).toBeUndefined();
  });
});
