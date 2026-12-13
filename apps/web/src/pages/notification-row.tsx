import {
  BookOpenIcon,
  CalendarIcon,
  ChartColumnIcon,
  InboxIcon,
  ListChecksIcon,
} from "@/features/dashboard/dashboard-icons";
import { type Locale } from "@/i18n/config";
import { formatDate, plural } from "@/i18n/format";
import { type Dictionary, useI18n } from "@/i18n/locale-data";
import { noticeAge } from "@/features/notifications/inbox";
import {
  type DailySummary,
  type ParentNotification,
} from "@/features/notifications/notifications-api";

type RowProps = {
  item: ParentNotification;
  /** On the page: today's show the time, older ones the day. */
  today?: boolean;
  /** In the bell's dropdown: the notice's age at this time ("10 min ago"), and its lighter tint. */
  now?: Date;
  summary?: DailySummary;
  onOpen: () => void;
};

/** The dropdown's age (tibyan v2 "10 · Notifications"): "10 min ago", "Yesterday", "2 Dec". */
function ageText(locale: Locale, t: Dictionary["notifications"], created: Date, now: Date) {
  const age = noticeAge(created, now);
  switch (age.unit) {
    case "now":
      return t.ago.now;
    case "minutes":
      return plural(locale, age.count, t.ago.minutes);
    case "hours":
      return plural(locale, age.count, t.ago.hours);
    case "yesterday":
      return t.ago.yesterday;
    case "date":
      // The design's "2 Dec" and "2 ديسمبر".
      return locale === "en"
        ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(created)
        : formatDate(locale, created, { day: "numeric", month: "long" });
  }
}

/** The design's icon for each kind of notice. */
function KindIcon({ type }: { type: ParentNotification["type"] }) {
  switch (type) {
    case "quran_session_incomplete":
      return <BookOpenIcon className="size-5" />;
    case "weekly_insight":
      return <ChartColumnIcon className="size-5" />;
    case "lesson_starting":
    case "lesson_cancelled":
      return <CalendarIcon className="size-5" />;
    case "teacher_message":
    case "parent_message":
      return <InboxIcon className="size-5" />;
    default:
      return <ListChecksIcon className="size-5" />;
  }
}

/**
 * PD/Notification item: 16px radius, 14px by 16px, 12px gaps. Unread: a brand tint at 8%, a bold
 * title and an 8px brand dot. The icon bubble takes the domain colour (Quran) or the brand. The
 * same row on the Notifications page (the history) and in the bell's dropdown, where the design
 * gives the age instead of the time and a 5% tint.
 */
export function NotificationRow({ item, today = false, now, summary, onOpen }: RowProps) {
  const { dict, locale } = useI18n();
  const t = dict.notifications;
  const created = new Date(item.createdAt);
  const time = now
    ? ageText(locale, t, created, now)
    : today
      ? formatDate(locale, created, { timeStyle: "short" })
      : formatDate(locale, created, { day: "numeric", month: "short" });
  const unreadTint = now
    ? "bg-[rgb(91_46_255/0.05)] hover:bg-[rgb(91_46_255/0.11)]"
    : "bg-[rgb(91_46_255/0.08)] hover:bg-[rgb(91_46_255/0.14)]";
  // The dropdown's row keeps 72px even with a one-line title.
  const minHeight = now ? "min-h-18" : "";
  const quran = item.type === "quran_session_incomplete";
  // Lessons and messages say it all in their title.
  const description =
    item.type === "quran_session_incomplete"
      ? t.quranIncomplete
      : item.type === "weekly_insight"
        ? t.weeklyInsight
        : item.type === "daily_summary"
          ? summary
            ? summary.lines.map((line) => line[locale]).join(" · ")
            : t.dailySummary
          : undefined;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={item.read ? undefined : `${item.title[locale]}, ${t.unreadLabel}`}
      className={`flex w-full items-start gap-3 rounded-2xl px-4 py-3.5 text-start ${minHeight} focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        item.read ? "hover:bg-surface-muted" : unreadTint
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-full ${
          quran ? "bg-[#e3faf0] text-[#1f9968]" : "bg-[rgb(91_46_255/0.12)] text-primary"
        }`}
      >
        <KindIcon type={item.type} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <bdi
            className={`min-w-0 flex-1 leading-6 text-ink ${item.read ? "font-medium" : "font-bold"}`}
          >
            {item.title[locale]}
          </bdi>
          <span className="shrink-0 text-sm leading-5 font-medium text-ink-muted">{time}</span>
          {!item.read && (
            <span
              aria-hidden="true"
              className="size-2 shrink-0 self-center rounded-full bg-primary"
            />
          )}
        </span>
        {description && (
          <span className="text-sm leading-[22px] font-medium text-ink-muted">{description}</span>
        )}
      </span>
    </button>
  );
}
