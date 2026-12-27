import { describe, expect, it } from "vitest";
import { type GroupDraft, toGroupAnswer } from "@/features/teacher/api/group-api";
import { draftProblems } from "./group-draft";

const ZONE = "Asia/Amman";
// 17:10 in Amman (UTC+3)
const NOW = new Date("2026-12-03T14:10:00.000Z");
const DRAFT: GroupDraft = {
  title: "Tajweed together",
  url: "https://meet.google.com/abc-defg-hij",
  date: "2026-12-05",
  time: "16:00",
  minutes: 45,
  subject: "quran",
  ageBand: null,
  seats: "6",
};
const problems = (change: Partial<GroupDraft>) => [
  ...draftProblems({ ...DRAFT, ...change }, ZONE, NOW),
];

describe("a new group session", () => {
  it("needs a title, a Google Meet link, a date and a time", () => {
    expect(problems({})).toEqual([]);
    expect(problems({ title: " ", url: "https://zoom.us/j/1", date: "", time: "" })).toEqual([
      "title",
      "url",
      "date",
      "time",
    ]);
  });

  it("starts in the future, in the family time zone, at most 90 days ahead", () => {
    expect(problems({ date: "2026-12-03", time: "17:10" })).toEqual(["past"]);
    expect(problems({ date: "2026-12-03", time: "17:11" })).toEqual([]);
    expect(problems({ date: "2027-03-20" })).toEqual(["far"]);
  });

  it("has 2 to 100 seats", () => {
    const bad = ["", "1", "2", "2.5", "100", "101"].filter(
      (seats) => problems({ seats }).length > 0,
    );
    expect(bad).toEqual(["", "1", "2.5", "101"]);
  });

  it("says which 409 the API gave", () => {
    const refused = (status: number, code?: string) =>
      toGroupAnswer({ ok: false, error: { kind: "conflict", status, ...(code ? { code } : {}) } });
    expect(toGroupAnswer({ ok: true, data: {} })).toBe("done");
    expect(refused(409, "link_taken")).toBe("link-taken");
    expect(refused(409, "time_taken")).toBe("time-taken");
    expect(refused(404)).toBe("gone");
    expect(refused(500)).toBe("failed");
  });
});
