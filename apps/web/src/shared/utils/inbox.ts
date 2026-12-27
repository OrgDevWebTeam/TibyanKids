import { type ParentNotification } from "@/shared/api/notifications-api";

// How the Notifications page lays out the inbox (Figma "Parent Dashboard", section 13): "Today"
// and "Past" groups, newest first. Pure, so it is easy to test.

/** YYYY-MM-DD of a time in the browser's time zone. */
function localDay(time: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${time.getFullYear()}-${pad(time.getMonth() + 1)}-${pad(time.getDate())}`;
}

/** Splits the inbox into today's notifications and the earlier ones, keeping the order. */
export function groupByDay(
  notifications: ParentNotification[],
  now: Date,
): { today: ParentNotification[]; past: ParentNotification[] } {
  const today = localDay(now);
  const groups = { today: [] as ParentNotification[], past: [] as ParentNotification[] };
  for (const item of notifications) {
    groups[localDay(new Date(item.createdAt)) === today ? "today" : "past"].push(item);
  }
  return groups;
}

/**
 * How old a notice is in the bell's dropdown (tibyan v2, "10 · Notifications"): "10 min ago",
 * "1 h ago", "Yesterday", then its date ("2 Dec"). Under a minute (or a clock ahead of ours) is
 * "now"; hours count only on the same day, so last night's notice is "Yesterday".
 */
export type NoticeAge =
  { unit: "now" | "yesterday" | "date" } | { unit: "minutes" | "hours"; count: number };

const MINUTE_MS = 60 * 1000;

export function noticeAge(createdAt: Date, now: Date): NoticeAge {
  const minutes = Math.floor((now.getTime() - createdAt.getTime()) / MINUTE_MS);
  if (minutes < 1) return { unit: "now" };
  if (minutes < 60) return { unit: "minutes", count: minutes };
  if (localDay(createdAt) === localDay(now)) {
    return { unit: "hours", count: Math.floor(minutes / 60) };
  }
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  return localDay(createdAt) === localDay(yesterday) ? { unit: "yesterday" } : { unit: "date" };
}

/**
 * How the page dates a notice of an earlier day (Figma, section 13): "Yesterday", the weekday for
 * the last six days ("Mon"), then its date ("22 Nov").
 */
export function pastDay(createdAt: Date, now: Date): "yesterday" | "weekday" | "date" {
  const daysAgo = (days: number) =>
    localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));
  const day = localDay(createdAt);
  if (day === daysAgo(1)) return "yesterday";
  return day > daysAgo(7) && day < daysAgo(1) ? "weekday" : "date";
}

/** The page after more notifications were loaded, without one twice (a page can overlap). */
export function appendPage(
  shown: ParentNotification[],
  page: ParentNotification[],
): ParentNotification[] {
  const seen = new Set(shown.map((item) => item.id));
  return [...shown, ...page.filter((item) => !seen.has(item.id))];
}
