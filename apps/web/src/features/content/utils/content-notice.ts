import { type ParentNotification } from "@/shared/api/notifications-api";

// The content admin's notices on their Notifications page (tibyan v2, "content admin" ·
// Notifications, 217-166464): the icon of each kind, the line under the sentence, and the page a
// notice opens. Pure, so it is easy to test.

/** Ola's icons: x for rejected, a tick for approved, a triangle for a report, a globe for live. */
export type ContentNoticeIcon = "rejected" | "approved" | "reported" | "live" | "other";

export function contentNoticeIcon(type: ParentNotification["type"]): ContentNoticeIcon {
  switch (type) {
    case "content_rejected":
      return "rejected";
    case "content_approved":
      return "approved";
    case "content_reported":
      return "reported";
    case "content_published":
      return "live";
    default:
      return "other";
  }
}

/**
 * The line under the sentence: the API's line, with the reviewer's first note before it on a
 * rejected notice ("The question gives the answer away. Edit it, then resend it to review.").
 */
export function contentNoticeLine(
  item: ParentNotification,
  locale: "ar" | "en",
): string | undefined {
  const line = item.details?.[locale];
  if (item.type !== "content_rejected" || !item.note) return line;
  const note = /[.!?؟。]$/.test(item.note.trim()) ? item.note.trim() : `${item.note.trim()}.`;
  return line ? `${note} ${line}` : note;
}

/**
 * Where a notice leads in the workspace: an approved one to In review, under Approved; the others
 * to the content in the Content editor (its id travels in the link's state). None without content.
 */
export function contentNoticeTarget(
  item: ParentNotification,
): { page: string; id?: string } | undefined {
  if (item.type === "content_approved") return { page: "in-review?tab=approved" };
  return item.contentId ? { page: "content/edit", id: item.contentId } : undefined;
}
