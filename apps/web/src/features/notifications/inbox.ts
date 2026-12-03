import { type ParentNotification } from "./notifications-api";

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

/** The page after more notifications were loaded, without one twice (a page can overlap). */
export function appendPage(
  shown: ParentNotification[],
  page: ParentNotification[],
): ParentNotification[] {
  const seen = new Set(shown.map((item) => item.id));
  return [...shown, ...page.filter((item) => !seen.has(item.id))];
}
