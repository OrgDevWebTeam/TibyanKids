import { type ParentNotification } from "@/shared/api/notifications-api";

// The content admin's notices on their Notifications page (tibyan v2, "content admin" ·
// Notifications, 217-166464): the icon of each kind, the line under the sentence, and the page a
// notice opens. Pure, so it is easy to test.

/** Ola's icons: x for rejected, a tick for approved, a triangle for a report, a globe for live. */
export type ContentNoticeIcon = "rejected" | "approved" | "reported" | "live" | "other";

/** Which icon a notice gets. */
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

/** The line under the notice, with the reviewer's first note when it was sent back. */
export function contentNoticeLine(
  item: ParentNotification,
  locale: "ar" | "en",
): string | undefined {
  const line = item.details?.[locale];
  if (item.type !== "content_rejected" || !item.note) return line;
  const note = /[.!?؟。]$/.test(item.note.trim()) ? item.note.trim() : `${item.note.trim()}.`;
  return line ? `${note} ${line}` : note;
}

/** The page a notice opens; none without content. */
export function contentNoticeTarget(
  item: ParentNotification,
): { page: string; id?: string } | undefined {
  if (item.type === "content_approved") return { page: "in-review?tab=approved" };
  return item.contentId ? { page: "content/edit", id: item.contentId } : undefined;
}
