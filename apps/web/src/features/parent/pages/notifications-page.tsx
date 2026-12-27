import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useState } from "react";
import { useNavigate, useRevalidator } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { BellIcon } from "@/shared/components/dashboard-icons";
import { appendPage, groupByDay } from "@/shared/utils/inbox";
import { NotificationRow } from "@/shared/components/notification-row";
import {
  type DailySummary,
  type ParentNotification,
  listNotifications,
  listSummaries,
  markAllRead,
  markRead,
} from "@/shared/api/notifications-api";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { useDashboard } from "@/features/parent/utils/dashboard-context";
import { LessonNoticeRow } from "@/features/parent/components/lesson-notice-row";
import { noticePage, noticeState } from "@/features/parent/utils/notice-page";

// Notifications (FE-11, BE-11): Figma "Parent Dashboard", section 13, "Notifications" and
// "Notifications · Empty". The parent's inbox, newest first, in "Today" and "Past": each child's
// daily summary (its 3 lines, facts only), a Quran session that ran out of time, a teacher's note. Opening one
// marks it read (the unread row's tint and dot go). "Mark all as read" marks them all, the
// older pages too. Older pages load on demand. A notice opens its
// page for that child: the dashboard, the weekly report, Quran progress or the sessions.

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

/** The parent's notifications. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.notifications;
  const revalidator = useRevalidator();
  const navigate = useNavigate();
  const { kids, lessonNotices } = useDashboard();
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
    const page = noticePage(locale, item, kids);
    if (page) void navigate(page, { state: noticeState(item) });
    if (item.read || session.status !== "signed-in") return;
    const result = await markRead(session.token, item.id);
    if (result.ok) showRead(item);
  }

  function showRead(item: ParentNotification) {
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

  /** A lesson about to start has its own row, with Join. */
  function lessonRow(item: ParentNotification) {
    const lesson = lessonNotices.lessons.get(item.id);
    const kid = kids.find(({ id }) => id === item.childId);
    return lesson && kid ? (
      <LessonNoticeRow
        item={item}
        lesson={lesson}
        childName={kid.name}
        now={lessonNotices.now}
        onRead={() => showRead(item)}
      />
    ) : undefined;
  }

  async function markAll() {
    const session = getSession();
    if (state.status !== "ready" || session.status !== "signed-in") return;
    const newest = state.items[0];
    if (!newest) return;
    setBusy(true);
    const result = await markAllRead(session.token, newest.id);
    setBusy(false);
    if (!result.ok) return load();
    setState({
      ...state,
      unread: result.data.unread,
      items: state.items.map((item) => ({ ...item, read: true })),
    });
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col">
          <h1 className="text-2xl leading-8 font-bold text-ink lg:text-[32px] lg:leading-10">
            {t.title}
          </h1>
          <p className="leading-6 font-medium text-ink-muted">
            {ready && ready.unread > 0 ? plural(locale, ready.unread, t.unread) : t.nothingNew}
          </p>
        </div>
        {ready && ready.unread > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markAll()}
            className="-mx-1 min-h-11 rounded-control px-1 leading-6 font-bold text-link underline decoration-2 underline-offset-[3px] hover:bg-background focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus active:bg-secondary disabled:opacity-60"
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
                      {lessonRow(item) ?? (
                        <NotificationRow
                          item={item}
                          today={group === "today"}
                          summary={item.summaryId ? ready.summaries.get(item.summaryId) : undefined}
                          childName={kids.find((kid) => kid.id === item.childId)?.name}
                          onOpen={() => void open(item)}
                        />
                      )}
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
