import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useRevalidator } from "react-router";
import { PageTitle } from "@/components/page-title";
import {
  BellIcon,
  BookOpenIcon,
  ChartColumnIcon,
  ListChecksIcon,
} from "@/features/dashboard/dashboard-icons";
import { appendPage, groupByDay } from "@/features/notifications/inbox";
import {
  type DailySummary,
  type ParentNotification,
  listNotifications,
  listSummaries,
  markRead,
} from "@/features/notifications/notifications-api";
import { formatDate, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { useDashboard } from "./dashboard-context";

// Notifications (FE-11, BE-11): Figma "Parent Dashboard", section 13, "Notifications" and
// "Notifications · Empty". The parent's inbox, newest first, in "Today" and "Past": each child's
// daily summary (its 3 lines, facts only) and a Quran session that ran out of time. Opening one
// marks it read (the unread row's tint and dot go). "Mark all as read" marks the loaded ones: the
// API has no call for all of them. Older pages load on demand. A weekly report's notice (BE-12)
// opens the child's Weekly reports tab. The design's teacher notes and session links come with
// their APIs.

const CARD =
  "rounded-card border border-[#eeebf7] bg-surface p-4 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] dark:border-line sm:p-6";

type State =
  | { status: "loading" }
  | { status: "failed" }
  | {
      status: "ready";
      unread: number;
      items: ParentNotification[];
      next: string | null;
      /** Each summary's lines, by its id. */
      summaries: Map<string, DailySummary>;
    };

/** The summaries of the children named in these notifications (the last 7 days of each). */
async function summariesFor(token: string, items: ParentNotification[]) {
  const children = [...new Set(items.flatMap((item) => (item.childId ? [item.childId] : [])))];
  const found = new Map<string, DailySummary>();
  const results = await Promise.all(children.map((childId) => listSummaries(token, childId)));
  for (const result of results) {
    if (result.ok) for (const summary of result.data) found.set(summary.id, summary);
  }
  return found;
}

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.notifications;
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const { selectChild } = useDashboard();
  const [state, setState] = useState<State>({ status: "loading" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState({ status: "loading" });
    const inbox = await listNotifications(session.token);
    if (!inbox.ok) return setState({ status: "failed" });
    const summaries = await summariesFor(session.token, inbox.data.notifications);
    setState({
      status: "ready",
      unread: inbox.data.unread,
      items: inbox.data.notifications,
      next: inbox.data.next,
      summaries,
    });
  }, []);

  useEffect(() => void load(), [load]);

  async function open(item: ParentNotification) {
    const session = getSession();
    if (item.type === "weekly_insight" && item.childId) {
      selectChild(item.childId);
      void navigate(`/${locale}/dashboard/weekly`);
    }
    if (item.read || session.status !== "signed-in") return;
    const result = await markRead(session.token, item.id);
    if (!result.ok) return;
    setState((current) =>
      current.status === "ready"
        ? {
            ...current,
            unread: Math.max(0, current.unread - 1),
            items: current.items.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
          }
        : current,
    );
    // The bell's dot in the top bar.
    void revalidator.revalidate();
  }

  async function markAll() {
    const session = getSession();
    if (state.status !== "ready" || session.status !== "signed-in") return;
    setBusy(true);
    const unread = state.items.filter((item) => !item.read);
    await Promise.all(unread.map((item) => markRead(session.token, item.id)));
    setBusy(false);
    await load();
    void revalidator.revalidate();
  }

  async function more() {
    const session = getSession();
    if (state.status !== "ready" || !state.next || session.status !== "signed-in") return;
    setBusy(true);
    const page = await listNotifications(session.token, state.next);
    setBusy(false);
    if (!page.ok) return;
    const summaries = await summariesFor(session.token, page.data.notifications);
    setState({
      ...state,
      items: appendPage(state.items, page.data.notifications),
      next: page.data.next,
      summaries: new Map([...state.summaries, ...summaries]),
    });
  }

  const ready = state.status === "ready" ? state : undefined;
  const groups = ready ? groupByDay(ready.items, new Date()) : undefined;

  return (
    <>
      <PageTitle title={t.title} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col">
          <h1 className="text-[32px] leading-10 font-bold text-ink">{t.title}</h1>
          <p className="leading-6 font-medium text-ink-muted">
            {ready && ready.unread > 0 ? plural(locale, ready.unread, t.unread) : t.nothingNew}
          </p>
        </div>
        {ready && ready.items.some((item) => !item.read) && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markAll()}
            className="min-h-11 rounded-control leading-6 font-bold text-link underline decoration-2 underline-offset-[3px] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:opacity-60"
          >
            {t.markAll}
          </button>
        )}
      </div>

      {state.status === "loading" && (
        <div aria-busy="true" className={`${CARD} flex flex-col gap-2`}>
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      )}

      {state.status === "failed" && (
        <div role="alert" className={`${CARD} flex flex-col items-start gap-3`}>
          <p className="font-bold text-ink">{t.loadFailed}</p>
          <Button variant="secondary" onClick={() => void load()}>
            {dict.common.retry}
          </Button>
        </div>
      )}

      {ready && ready.items.length === 0 && (
        // Notifications · Empty: a 120px bell bubble, the title and one line, 48px above and below.
        <div className={`${CARD} flex flex-col items-center gap-3 px-6 py-12 text-center`}>
          <span
            aria-hidden="true"
            className="grid size-[120px] place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary"
          >
            <BellIcon className="size-12" />
          </span>
          <h2 className="text-xl leading-7 font-bold text-ink">{t.emptyTitle}</h2>
          <p className="leading-6 font-medium text-ink-muted">{t.emptyBody}</p>
        </div>
      )}

      {ready && groups && ready.items.length > 0 && (
        <div className={`${CARD} flex flex-col gap-6`}>
          {(["today", "past"] as const).map((group) =>
            groups[group].length === 0 ? null : (
              <section key={group} aria-labelledby={`notifications-${group}`}>
                <h2
                  id={`notifications-${group}`}
                  className="mb-2 leading-[22px] font-bold text-ink-muted"
                >
                  {t.groups[group]}
                </h2>
                <ul className="flex flex-col gap-1">
                  {groups[group].map((item) => (
                    <li key={item.id}>
                      <NotificationRow
                        item={item}
                        today={group === "today"}
                        summary={item.summaryId ? ready.summaries.get(item.summaryId) : undefined}
                        onOpen={() => void open(item)}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ),
          )}
          {ready.next && (
            <Button
              variant="ghost"
              className="self-center"
              loading={busy}
              onClick={() => void more()}
            >
              {t.older}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

type RowProps = {
  item: ParentNotification;
  today: boolean;
  summary?: DailySummary;
  onOpen: () => void;
};

/**
 * PD/Notification item: 16px radius, 14px by 16px, 12px gaps. Unread: a brand tint at 8%, a bold
 * title and an 8px brand dot. The icon bubble takes the domain colour (Quran) or the brand.
 */
function NotificationRow({ item, today, summary, onOpen }: RowProps) {
  const { dict, locale } = useI18n();
  const t = dict.notifications;
  const created = new Date(item.createdAt);
  const time = today
    ? formatDate(locale, created, { timeStyle: "short" })
    : formatDate(locale, created, { day: "numeric", month: "short" });
  const quran = item.type === "quran_session_incomplete";
  const weekly = item.type === "weekly_insight";
  const description = quran
    ? t.quranIncomplete
    : weekly
      ? t.weeklyInsight
      : summary
        ? summary.lines.map((line) => line[locale]).join(" · ")
        : t.dailySummary;

  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={item.read ? undefined : `${item.title[locale]}, ${t.unreadLabel}`}
      className={`flex w-full items-start gap-3 rounded-2xl px-4 py-3.5 text-start focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
        item.read ? "hover:bg-surface-muted" : "bg-[rgb(91_46_255/0.08)]"
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-full ${
          quran ? "bg-[#e3faf0] text-[#1f9968]" : "bg-[rgb(91_46_255/0.12)] text-primary"
        }`}
      >
        {quran ? (
          <BookOpenIcon className="size-5" />
        ) : weekly ? (
          <ChartColumnIcon className="size-5" />
        ) : (
          <ListChecksIcon className="size-5" />
        )}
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
        <span className="text-sm leading-[22px] font-medium text-ink-muted">{description}</span>
      </span>
    </button>
  );
}
