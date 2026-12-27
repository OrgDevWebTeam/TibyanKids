import { describe, expect, it } from "vitest";
import ar from "@/shared/i18n/dictionaries/ar.json";
import en from "@/shared/i18n/dictionaries/en.json";
import { type ParentNotification } from "@/shared/api/notifications-api";
import { parentNotice } from "./parent-notice";

const notice = (
  type: ParentNotification["type"],
  title: ParentNotification["title"],
): ParentNotification => ({
  id: "n1",
  type,
  title,
  childId: "c1",
  read: false,
  createdAt: "2026-12-07T06:00:00.000Z",
});

const WEEKLY = notice("weekly_insight", {
  en: "Weekly report available: 2026-11-30 - 2026-12-06",
  ar: "التقرير الأسبوعي متاح: 2026-11-30 - 2026-12-06",
});
const DAILY = notice("daily_summary", {
  en: "Layla's day: 2026-12-06",
  ar: "يوم ليلى: 2026-12-06",
});

describe("parentNotice", () => {
  it("says what happened after the child's name, with the details under it", () => {
    expect(parentNotice(WEEKLY, "Layla", "en", en.notifications)).toEqual({
      title: "Layla’s weekly report is ready",
      details: "The week of 30 Nov to 6 Dec. Open it to read the report.",
    });
    expect(parentNotice(WEEKLY, "ليلى", "ar", ar.notifications)).toEqual({
      title: "ليلى: التقرير الأسبوعي جاهز",
      details: "أسبوع 30 نوفمبر إلى 6 ديسمبر. افتحه لقراءة التقرير.",
    });
  });

  it("gives the day's lines when the summary is loaded, and the day alone before", () => {
    expect(parentNotice(DAILY, "Layla", "en", en.notifications)?.details).toBe(
      "What your child did on 6 Dec.",
    );
    const line = (text: string) => ({ en: text, ar: text });
    const summary = { id: "s1", date: "2026-12-06", lines: [line("Quran"), line("Learning")] };
    expect(parentNotice(DAILY, "Layla", "en", en.notifications, summary)?.details).toBe(
      "6 Dec · Quran · Learning",
    );
  });

  it("keeps which lesson was cancelled, without the name twice", () => {
    const cancelled = notice("lesson_cancelled", {
      en: "Layla: the teacher cancelled the lesson on Monday, 14 December.",
      ar: "ليلى: ألغى المعلم درس الاثنين 14 ديسمبر.",
    });
    expect(parentNotice(cancelled, "Layla", "en", en.notifications)).toEqual({
      title: "Layla’s lesson was cancelled",
      details: "The teacher cancelled the lesson on Monday, 14 December.",
    });
  });

  it("has no words for the teacher's notices", () => {
    const message = notice("parent_message", { en: "New message", ar: "رسالة جديدة" });
    expect(parentNotice(message, "Layla", "en", en.notifications)).toBeUndefined();
  });
});
