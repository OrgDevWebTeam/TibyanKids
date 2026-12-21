import { Button } from "@tibyan/ui";
import { useState } from "react";
import { Link, useLoaderData, useNavigate, useRevalidator } from "react-router";
import { LoadFailed } from "@/components/load-failed";
import { PageTitle } from "@/components/page-title";
import {
  BellIcon,
  CalendarIcon,
  CircleAlertIcon,
  CircleXIcon,
  ClockIcon,
  MessageCircleIcon,
  MicIcon,
} from "@/features/dashboard/dashboard-icons";
import { DashboardPlanets } from "@/features/dashboard/dashboard-planets";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { TEACHER_CARD } from "@/features/dashboard/teacher-frame";
import { appendPage, groupByDay, noticeAge } from "@/features/notifications/inbox";
import { markRead } from "@/features/notifications/notifications-api";
import {
  type TeacherNoticeKind,
  type TeacherNotification,
  assignedNames,
  listTeacherInbox,
  markAllRead,
  noticeTarget,
  teacherNotice,
} from "@/features/notifications/teacher-notice";
import { formatDate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// The teacher's notifications (Figma "Teacher dashboard", 9 · Notifications, List and Empty): the
// inbox, newest first, under Today and Earlier. Opening a notice marks it read and takes the
// teacher to its page; "Join session" opens Reserved sessions, where the lesson is joined (the
// link is never in a notice).

/** The list's card (Notification list): 16px inside, its rows 8px apart. */
const LIST_CARD =
  "flex flex-col gap-2 rounded-card border border-line bg-surface p-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

const STARTING_MS = 15 * 60 * 1000;

type Inbox = { items: TeacherNotification[]; next: string | null };
type Data = { inbox: ApiResult<Inbox>; names: Map<string, string> };

export async function loader(): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const [inbox, names] = await Promise.all([
    listTeacherInbox(session.token),
    assignedNames(session.token),
  ]);
  return {
    inbox,
    names: names.ok ? names.data : new Map(),
  };
}

export function Component() {
  const data = useLoaderData<Data>();
  const { dict } = useI18n();
  const t = dict.teacher.notifications;
  const revalidator = useRevalidator();
  const [shown, setShown] = useState<Inbox | undefined>(
    data.inbox.ok ? data.inbox.data : undefined,
  );
  const [busy, setBusy] = useState(false);
  // A new load (after "Mark all as read") replaces what is shown.
  const [loaded, setLoaded] = useState(data.inbox);
  if (loaded !== data.inbox) {
    setLoaded(data.inbox);
    setShown(data.inbox.ok ? data.inbox.data : undefined);
  }

  function showRead(id: string) {
    setShown(
      (current) =>
        current && {
          ...current,
          items: current.items.map((item) => (item.id === id ? { ...item, read: true } : item)),
        },
    );
  }

  async function markAll() {
    const session = getSession();
    const newest = shown?.items[0];
    if (!newest || session.status !== "signed-in") return;
    setBusy(true);
    const result = await markAllRead(session.token, newest.id);
    setBusy(false);
    if (!result.ok) return;
    setShown(
      (current) =>
        current && { ...current, items: current.items.map((item) => ({ ...item, read: true })) },
    );
    // The bell's dot in the top bar
    void revalidator.revalidate();
  }

  async function more() {
    const session = getSession();
    if (!shown?.next || session.status !== "signed-in") return;
    setBusy(true);
    const page = await listTeacherInbox(session.token, shown.next);
    setBusy(false);
    if (page.ok) {
      setShown({ items: appendPage(shown.items, page.data.items), next: page.data.next });
    }
  }

  const groups = shown && groupByDay(shown.items, new Date());

  return (
    <>
      <PageTitle title={t.title} />
      <DashboardPlanets
        page={
          shown && shown.items.length === 0 ? "teacherNotificationsEmpty" : "teacherNotifications"
        }
      />
      {/* Above the planets, which sit behind the cards. */}
      <div className="relative z-10 flex flex-col gap-6">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{t.title}</h1>
          {shown?.items.some((item) => !item.read) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void markAll()}
              className={`min-h-11 rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 disabled:opacity-60 ${FOCUS_RING}`}
            >
              {t.markAll}
            </button>
          )}
        </header>

        {!shown && <LoadFailed />}

        {shown?.items.length === 0 && (
          <section className={`${TEACHER_CARD} items-center px-6 py-8 text-center lg:py-12`}>
            <span
              aria-hidden="true"
              className="grid size-24 place-items-center rounded-full bg-secondary text-primary"
            >
              <BellIcon className="size-10" />
            </span>
            <h2 className="text-xl leading-7 font-bold text-ink">{t.emptyTitle}</h2>
            <p className="leading-6 font-medium text-ink-muted">{t.emptyBody}</p>
          </section>
        )}

        {groups &&
          (["today", "past"] as const).map((group) =>
            groups[group].length === 0 ? null : (
              <section
                key={group}
                aria-labelledby={`notifications-${group}`}
                className="flex flex-col gap-3"
              >
                <h2 id={`notifications-${group}`} className="leading-6 font-bold text-ink-muted">
                  {t.groups[group]}
                </h2>
                <ul className={LIST_CARD}>
                  {groups[group].map((item) => (
                    <li key={item.id}>
                      <NoticeRow
                        item={item}
                        today={group === "today"}
                        names={data.names}
                        onRead={() => showRead(item.id)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ),
          )}

        {shown?.next && (
          <Button
            variant="ghost"
            className="self-center"
            loading={busy}
            onClick={() => void more()}
          >
            {dict.notifications.older}
          </Button>
        )}
      </div>
    </>
  );
}

/** The design's icon for each kind. */
function KindIcon({ kind }: { kind: TeacherNoticeKind }) {
  switch (kind) {
    case "recording":
      return <MicIcon className="size-5" />;
    case "reply":
      return <MessageCircleIcon className="size-5" />;
    case "tomorrow":
      return <ClockIcon className="size-5" />;
    case "cancelled":
      return <CircleXIcon className="size-5" />;
    case "report":
      return <CircleAlertIcon className="size-5" />;
    default:
      return <CalendarIcon className="size-5" />;
  }
}

/**
 * One notice: the icon, the heading and its line, the time ("Now", "4:12 PM", "Yesterday",
 * "Tue 1 Dec") and, while unread, a tint and a dot. Opening it marks it read.
 */
function NoticeRow({
  item,
  today,
  names,
  onRead,
}: {
  item: TeacherNotification;
  today: boolean;
  names: ReadonlyMap<string, string>;
  onRead: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.notifications;
  const navigate = useNavigate();
  const notice = teacherNotice(item, locale, t.headings, names);
  const created = new Date(item.createdAt);
  const age = noticeAge(created, new Date());
  // A lesson's notice comes as it opens, 15 minutes before: until it starts, it is "Now"
  const starting = notice.kind === "starting" && Date.now() - created.getTime() < STARTING_MS;
  const time =
    age.unit === "now" || starting
      ? t.now
      : today
        ? formatDate(locale, created, { timeStyle: "short" })
        : age.unit === "yesterday"
          ? dict.notifications.ago.yesterday
          : `${formatDate(locale, created, { weekday: "short" })} ${formatDate(locale, created, { day: "numeric" })} ${formatDate(locale, created, { month: "short" })}`;
  const target = noticeTarget(notice.kind);

  function read() {
    const session = getSession();
    if (item.read || session.status !== "signed-in") return;
    void markRead(session.token, item.id).then((result) => result.ok && onRead());
  }

  function open() {
    read();
    if (target) void navigate(`/${locale}/teacher/${target}`);
  }

  return (
    <div
      className={`flex items-start gap-3 rounded-2xl py-3.5 ps-4 pe-5 ${item.read ? "" : "bg-[rgb(91_46_255/0.06)]"}`}
    >
      <span
        aria-hidden="true"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-primary"
      >
        <KindIcon kind={notice.kind} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-baseline gap-2">
          <button
            type="button"
            onClick={open}
            aria-label={
              item.read ? undefined : `${notice.heading}, ${dict.notifications.unreadLabel}`
            }
            className={`min-w-0 flex-1 rounded-control text-start leading-6 text-ink ${item.read ? "font-medium" : "font-bold"} ${FOCUS_RING}`}
          >
            <bdi dir={locale === "ar" ? "rtl" : "ltr"}>{notice.heading}</bdi>
          </button>
          <span className="shrink-0 text-sm leading-5 font-medium text-ink-muted">{time}</span>
          {!item.read && (
            <span
              aria-hidden="true"
              className="size-2 shrink-0 self-center rounded-full bg-primary"
            />
          )}
        </div>
        {notice.details && (
          <bdi
            dir={locale === "ar" ? "rtl" : "ltr"}
            className="text-sm leading-[22px] font-medium text-ink-muted"
          >
            {notice.details}
          </bdi>
        )}
        {notice.join && (
          <Link
            to={`/${locale}/teacher/sessions`}
            onClick={read}
            className={`mt-1 self-start rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-3 ${FOCUS_RING}`}
          >
            {t.join}
          </Link>
        )}
      </div>
    </div>
  );
}
