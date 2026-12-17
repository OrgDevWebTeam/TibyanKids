import { childPage } from "@/features/dashboard/child-address";
import {
  BILLING_NOTICES,
  type ParentNotification,
} from "@/features/notifications/notifications-api";
import { type Locale } from "@/i18n/config";
import { type NoteLink } from "./teacher-notes-card";

/**
 * The page a parent's notice opens; undefined when it has none: messages have no page yet, and a
 * child no longer among `kids` would open another child's page.
 */
export function noticePage(
  locale: Locale,
  item: ParentNotification,
  kids: { id: string }[],
): string | undefined {
  if (BILLING_NOTICES.some((type) => type === item.type))
    return `/${locale}/dashboard/subscription`;
  if (item.type === "report_resolved") return `/${locale}/dashboard/report`;
  if (!item.childId || !kids.some((kid) => kid.id === item.childId)) return undefined;
  switch (item.type) {
    case "daily_summary":
      return childPage(locale, "", item.childId);
    case "weekly_insight":
      return childPage(locale, "weekly", item.childId);
    case "quran_session_incomplete":
      return childPage(locale, "quran", item.childId);
    case "lesson_starting":
    case "lesson_cancelled":
      return childPage(locale, "sessions", item.childId);
    case "session_note":
      return childPage(locale, "sessions/past", item.childId);
    case "task_done":
    case "task_reminder":
      return childPage(locale, "tasks", item.childId);
    default:
      return undefined;
  }
}

/** A finished task's notice opens the Tasks page on that task. */
export type TaskLink = { assignmentId: string };

/** What that page opens on: a teacher's notice leads to its note, a finished task to its task. */
export function noticeState(item: ParentNotification): NoteLink | TaskLink | undefined {
  if (item.noteId) return { noteId: item.noteId, reply: false };
  return item.assignmentId ? { assignmentId: item.assignmentId } : undefined;
}
