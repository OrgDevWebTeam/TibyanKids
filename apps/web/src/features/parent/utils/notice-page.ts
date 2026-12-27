import { childPage } from "@/shared/utils/child-address";
import { BILLING_NOTICES, type ParentNotification } from "@/shared/api/notifications-api";
import { type Locale } from "@/shared/i18n/config";
import { type NoteLink } from "@/features/parent/components/teacher-notes-card";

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
    case "task_reminder":
      return childPage(locale, "tasks", item.childId);
    case "quran_session_incomplete":
      return childPage(locale, "quran", item.childId);
    case "lesson_starting":
    case "lesson_accepted":
    case "lesson_cancelled":
      return childPage(locale, "sessions", item.childId);
    case "session_note":
      return childPage(locale, "sessions/past", item.childId);
    default:
      return undefined;
  }
}

/** What that page opens on: a teacher's notice leads to its note. */
export function noticeState(item: ParentNotification): NoteLink | undefined {
  return item.noteId ? { noteId: item.noteId, reply: false } : undefined;
}
