import { describe, expect, it } from "vitest";
import { type ParentNotification } from "@/features/notifications/notifications-api";
import { noticePage } from "./notice-page";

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
    expect(page("teacher_message")).toBeUndefined();
  });

  it("opens nothing for a child no longer in the list", () => {
    expect(noticePage("en", notice("weekly_insight"), [])).toBeUndefined();
  });
});
