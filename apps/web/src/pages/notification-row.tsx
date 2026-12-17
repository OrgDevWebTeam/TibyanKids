import {
  BookOpenIcon,
  CalendarIcon,
  CircleAlertIcon,
  ClockIcon,
  CreditCardIcon,
  HeartIcon,
  InboxIcon,
  ListChecksIcon,
} from "@/features/dashboard/dashboard-icons";
import { type Locale } from "@/i18n/config";
import { formatDate, plural } from "@/i18n/format";
import { type Dictionary, useI18n } from "@/i18n/locale-data";
import { noticeAge, pastDay } from "@/features/notifications/inbox";
import { parentNotice } from "@/features/notifications/parent-notice";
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
  /** The parent's notices: the child it is about, named in the title. */
  childName?: string;
  onOpen: () => void;
};

/** "2 Dec" and "2 ديسمبر", as the design writes them. */
function dayMonth(locale: Locale, created: Date) {
  return locale === "en"
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(created)
    : formatDate(locale, created, { day: "numeric", month: "long" });
}

/** The day of an earlier notice on the page: "Yesterday", "Mon", "22 Nov". */
function pastText(locale: Locale, t: Dictionary["notifications"], created: Date) {
  const day = pastDay(created, new Date());
  if (day === "yesterday") return t.ago.yesterday;
  return day === "weekday"
    ? formatDate(locale, created, { weekday: locale === "en" ? "short" : "long" })
    : dayMonth(locale, created);
}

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
      return dayMonth(locale, created);
  }
}

/** The design's icon for each kind of notice. */
function KindIcon({ type }: { type: ParentNotification["type"] }) {
  switch (type) {
    case "quran_session_incomplete":
    case "session_note":
      return <BookOpenIcon className="size-5" />;
    case "report_resolved":
      return <CircleAlertIcon className="size-5" />;
    case "weekly_insight":
    case "lesson_starting":
    case "lesson_cancelled":
    case "lesson_booked":
    case "lesson_tomorrow":
      return <CalendarIcon className="size-5" />;
    case "payment_failed":
    case "renewal_soon":
    case "subscription_ended":
      return <CreditCardIcon className="size-5" />;
    case "teacher_message":
    case "parent_message":
      return <InboxIcon className="size-5" />;
    case "task_done":
      return <HeartIcon className="size-5" />;
    case "task_reminder":
      return <ClockIcon className="size-5" />;
    default:
      return <ListChecksIcon className="size-5" />;
  }
}

/** The icon bubble: the colours of the domain it is about, or the brand. */
const BUBBLE = {
  quran:
    "bg-[#d4f7e6] text-[#1f9968] in-data-[theme=dark]:bg-[#0a5238] in-data-[theme=dark]:text-[#96eabe]",
  arabic:
    "bg-[#fff4de] text-[#e5a300] in-data-[theme=dark]:bg-[#604607] in-data-[theme=dark]:text-[#ffdd99]",
  // Manners (the design's heart for a finished task)
  manners:
    "bg-[#ffe9e2] text-[#d46247] in-data-[theme=dark]:bg-[#5d2215] in-data-[theme=dark]:text-[#ffb49f]",
  brand: "bg-[rgb(91_46_255/0.12)] text-primary",
};

/**
 * PD/Notification item: 16px radius, 14px by 16px, 12px gaps. Unread: a brand tint at 5%, a bold
 * title and an 8px brand dot after the text, level with the title's first line. The same row on the
 * Notifications page (the history) and in the bell's dropdown, where the design gives the age
 * instead of the time.
 */
export function NotificationRow({
  item,
  today = false,
  now,
  summary,
  childName,
  onOpen,
}: RowProps) {
  const { dict, locale } = useI18n();
  const t = dict.notifications;
  const created = new Date(item.createdAt);
  const time = now
    ? ageText(locale, t, created, now)
    : today
      ? formatDate(locale, created, { timeStyle: "short" })
      : pastText(locale, t, created);
  const unreadTint = "bg-[rgb(91_46_255/0.05)] hover:bg-[rgb(91_46_255/0.11)]";
  // The dropdown's row keeps 72px even with a one-line title.
  const minHeight = now ? "min-h-18" : "";
  const domain =
    item.type === "quran_session_incomplete"
      ? "quran"
      : item.type === "task_done"
        ? "manners"
        : item.subject;
  // The teacher's notices, and one about a child no longer in the list, keep the API's title.
  const notice = childName ? parentNotice(item, childName, locale, t, summary) : undefined;
  const title = notice?.title ?? item.title[locale];
  // About the family's plan, so no child's name and the API's own title.
  const billing: Partial<Record<ParentNotification["type"], string>> = t.billing;
  // Only a note's and a task's: the other areas that share this row show their notices without it.
  const withLine: ParentNotification["type"][] = ["session_note", "task_done", "task_reminder"];
  const noteLine = withLine.includes(item.type) ? item.details?.[locale] : undefined;
  const description = notice?.details ?? noteLine ?? billing[item.type];

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={item.read ? undefined : `${title}, ${t.unreadLabel}`}
      className={`flex w-full items-start gap-3 rounded-2xl px-4 py-3.5 text-start ${minHeight} focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        item.read ? "hover:bg-surface-muted" : unreadTint
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-full ${
          BUBBLE[domain ?? "brand"]
        }`}
      >
        <KindIcon type={item.type} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center gap-2">
          {/* The page's direction: a Latin name first in an Arabic title must not turn it around. */}
          <bdi
            dir={locale === "ar" ? "rtl" : "ltr"}
            className={`min-w-0 flex-1 leading-6 text-ink ${item.read ? "font-medium" : "font-bold"}`}
          >
            {title}
          </bdi>
          <span className="shrink-0 text-sm leading-5 font-medium text-ink-muted">{time}</span>
        </span>
        {description && (
          <span className="text-sm leading-[22px] font-medium text-ink-muted">{description}</span>
        )}
      </span>
      {!item.read && (
        <span aria-hidden="true" className="mt-2 size-2 shrink-0 rounded-full bg-primary" />
      )}
    </button>
  );
}
