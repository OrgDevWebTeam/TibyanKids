import { childPage } from "@/features/dashboard/child-address";
import {
  BILLING_NOTICES,
  type ParentNotification,
} from "@/features/notifications/notifications-api";
import { type Locale } from "@/i18n/config";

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
    default:
      return undefined;
  }
}
