import { describe, expect, it } from "vitest";
import { appendPage, groupByDay } from "./inbox";
import { type ParentNotification } from "./notifications-api";

const item = (id: string, createdAt: string): ParentNotification => ({
  id,
  type: "daily_summary",
  title: { en: "Layla's day", ar: "يوم ليلى" },
  read: false,
  createdAt,
});

describe("groupByDay", () => {
  it("puts today's notifications apart from the earlier ones, in order", () => {
    const now = new Date(2026, 11, 3, 18, 0);
    const groups = groupByDay(
      [
        item("a", new Date(2026, 11, 3, 9, 0).toISOString()),
        item("b", new Date(2026, 11, 2, 23, 0).toISOString()),
        item("c", new Date(2026, 10, 30, 8, 0).toISOString()),
      ],
      now,
    );
    expect(groups.today.map((n) => n.id)).toEqual(["a"]);
    expect(groups.past.map((n) => n.id)).toEqual(["b", "c"]);
  });
});

describe("appendPage", () => {
  it("adds the older page without repeating a notification", () => {
    const shown = [item("a", "2026-12-03T09:00:00Z"), item("b", "2026-12-02T09:00:00Z")];
    const page = [item("b", "2026-12-02T09:00:00Z"), item("c", "2026-12-01T09:00:00Z")];
    expect(appendPage(shown, page).map((n) => n.id)).toEqual(["a", "b", "c"]);
  });
});
