import { describe, expect, it } from "vitest";
import { contentNoticeIcon, contentNoticeLine, contentNoticeTarget } from "./content-notice";
import { type ParentNotification } from "@/shared/api/notifications-api";

// Synthetic notices only
const notice = (patch: Partial<ParentNotification>): ParentNotification => ({
  id: "n1",
  type: "content_rejected",
  title: { en: '"Honesty challenge" was rejected', ar: "رُفض «تحدي الصدق»" },
  read: false,
  createdAt: "2026-12-20T08:00:00.000Z",
  ...patch,
});

describe("content notices", () => {
  it("gives Ola's icon for each kind", () => {
    expect(contentNoticeIcon("content_rejected")).toBe("rejected");
    expect(contentNoticeIcon("content_approved")).toBe("approved");
    expect(contentNoticeIcon("content_reported")).toBe("reported");
    expect(contentNoticeIcon("content_published")).toBe("live");
    expect(contentNoticeIcon("content_review_comment")).toBe("other");
  });

  it("puts the reviewer's note before the line of a rejected notice", () => {
    const line = { en: "Edit it, then resend it to review.", ar: "عدّله ثم أعد إرساله للمراجعة." };
    expect(
      contentNoticeLine(
        notice({ details: line, note: "The question gives the answer away." }),
        "en",
      ),
    ).toBe("The question gives the answer away. Edit it, then resend it to review.");
    // A note without a full stop gets one
    expect(contentNoticeLine(notice({ details: line, note: "Too hard" }), "ar")).toBe(
      "Too hard. عدّله ثم أعد إرساله للمراجعة.",
    );
    expect(contentNoticeLine(notice({ details: line }), "en")).toBe(line.en);
    expect(contentNoticeLine(notice({}), "en")).toBeUndefined();
  });

  it("keeps the note off the other kinds", () => {
    const line = { en: "Children can now see it on the Manners planet.", ar: "x" };
    expect(
      contentNoticeLine(notice({ type: "content_published", details: line, note: "No" }), "en"),
    ).toBe(line.en);
  });

  it("opens In review for an approval and the editor for the rest", () => {
    expect(contentNoticeTarget(notice({ type: "content_approved", contentId: "c1" }))).toEqual({
      page: "in-review?tab=approved",
    });
    expect(contentNoticeTarget(notice({ contentId: "c1" }))).toEqual({
      page: "content/edit",
      id: "c1",
    });
    expect(contentNoticeTarget(notice({ type: "content_review_comment" }))).toBeUndefined();
  });
});
