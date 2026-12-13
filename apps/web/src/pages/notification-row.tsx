import {
  BookOpenIcon,
  CalendarIcon,
  ChartColumnIcon,
  InboxIcon,
  ListChecksIcon,
} from "@/features/dashboard/dashboard-icons";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import {
  type DailySummary,
  type ParentNotification,
} from "@/features/notifications/notifications-api";

type RowProps = {
  item: ParentNotification;
  /** Today's show the time, older ones the day. */
  today: boolean;
  summary?: DailySummary;
  onOpen: () => void;
};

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
 * same row on the Notifications page (the history) and in the bell's dropdown.
 */
export function NotificationRow({ item, today, summary, onOpen }: RowProps) {
  const { dict, locale } = useI18n();
  const t = dict.notifications;
  const created = new Date(item.createdAt);
  const time = today
    ? formatDate(locale, created, { timeStyle: "short" })
    : formatDate(locale, created, { day: "numeric", month: "short" });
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
      className={`flex w-full items-start gap-3 rounded-2xl px-4 py-3.5 text-start focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        item.read
          ? "hover:bg-surface-muted"
          : "bg-[rgb(91_46_255/0.08)] hover:bg-[rgb(91_46_255/0.14)]"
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
