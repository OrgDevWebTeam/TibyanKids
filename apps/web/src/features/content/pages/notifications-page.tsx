import { AlertBanner, Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import {
  BellIcon,
  CircleCheckIcon,
  CircleXIcon,
  GlobeIcon,
  TriangleAlertIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { TeacherPageHeader } from "@/shared/components/teacher-frame";
import { appendPage } from "@/shared/utils/inbox";
import {
  contentNoticeIcon,
  contentNoticeLine,
  contentNoticeTarget,
} from "@/features/content/utils/content-notice";
import {
  type Inbox,
  type ParentNotification,
  listNotifications,
  markAllRead,
  markRead,
} from "@/shared/api/notifications-api";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { ageText } from "@/shared/components/notification-row";
import { useContentFrame } from "./content-layout";

// The content admin's Notifications (tibyan v2, "content admin" · Notifications, 217-166464, its
// tablet 264-138102, phone 574-221006 and loading 438-197867): updates on their content, its
// reviews and reports about it, newest first, under All and Unread with their counts. Opening a
// notice marks it read and takes them to it; "Mark all as read" marks what is on the screen.

const TABS = ["all", "unread"] as const;
type Tab = (typeof TABS)[number];

type State = { status: "loading" } | { status: "failed" } | { status: "ready"; inbox: Inbox };

/** Card: radius/2xl, Elevation/1, on the page's lavender. */
const CARD =
  "rounded-card bg-surface shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
/** Link (LinkButton): bold, underlined 2px at 3px. */
const LINK = `rounded-sm font-bold text-link underline decoration-2 underline-offset-[3px] hover:bg-background disabled:opacity-50 ${FOCUS_RING}`;

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.notifications;
  const navigate = useNavigate();
  const { setCounted, bellRead } = useContentFrame();
  const [tab, setTab] = useState<Tab>("all");
  const [state, setState] = useState<State>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [counts, setCounts] = useState<{ all: number; unread: number }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    setState({ status: "loading" });
    void listNotifications(session.token, undefined, tab === "unread" ? false : undefined).then(
      (result) => {
        if (!live) return;
        setState(result.ok ? { status: "ready", inbox: result.data } : { status: "failed" });
        if (!result.ok) return;
        setCounts(countsOf(result.data));
        // The bell's dot follows what the page read
        setCounted({ unread: result.data.unread });
      },
    );
    return () => {
      live = false;
    };
    // The bell marking notices read reads the page again
  }, [tab, attempt, bellRead, setCounted]);

  const items = state.status === "ready" ? state.inbox.notifications : [];
  const unread = counts?.unread ?? 0;

  /** Marks the newest notice on the screen and the older ones read, then reads the list again. */
  async function markAll() {
    const session = getSession();
    const newest = items[0];
    if (session.status !== "signed-in" || !newest || busy) return;
    setBusy(true);
    const result = await markAllRead(session.token, newest.id);
    setBusy(false);
    setFailed(!result.ok);
    if (!result.ok) return;
    setAttempt((n) => n + 1);
  }

  async function more() {
    const session = getSession();
    if (session.status !== "signed-in" || state.status !== "ready" || !state.inbox.next) return;
    const shown = state.inbox;
    setBusy(true);
    const result = await listNotifications(
      session.token,
      shown.next ?? undefined,
      tab === "unread" ? false : undefined,
    );
    setBusy(false);
    setFailed(!result.ok);
    if (!result.ok) return;
    setState({
      status: "ready",
      inbox: {
        ...result.data,
        notifications: appendPage(shown.notifications, result.data.notifications),
      },
    });
  }

  async function open(item: ParentNotification) {
    const session = getSession();
    // Read first, so the next page's bell counts it
    if (session.status === "signed-in" && !item.read) await markRead(session.token, item.id);
    const target = contentNoticeTarget(item);
    if (target) {
      void navigate(
        `/${locale}/admin/${target.page}`,
        target.id ? { state: { id: target.id } } : {},
      );
      return;
    }
    // A notice with nowhere to go is only marked read
    setState((current) =>
      current.status === "ready"
        ? {
            status: "ready",
            inbox: {
              ...current.inbox,
              notifications: current.inbox.notifications.map((n) =>
                n.id === item.id ? { ...n, read: true } : n,
              ),
            },
          }
        : current,
    );
    if (!item.read && counts) {
      const next = { ...counts, unread: Math.max(0, counts.unread - 1) };
      setCounts(next);
      setCounted({ unread: next.unread });
    }
  }

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader title={t.title} subtitle={t.subtitle}>
        {/* Ola's loading frame has no "Mark all as read"; nor is there one with nothing unread */}
        {state.status === "ready" && unread > 0 && items.length > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markAll()}
            className={`${LINK} self-start leading-6 lg:self-end`}
          >
            {t.markAll}
          </button>
        )}
      </TeacherPageHeader>

      <div role="group" aria-label={t.tabsLabel} className="flex flex-wrap gap-2">
        {TABS.map((name) => {
          const on = name === tab;
          // While the first page loads the tabs have no counts (438-197867)
          const label = counts
            ? t.tab
                .replace("{name}", t.tabs[name])
                .replace("{count}", formatNumber(locale, counts[name]))
            : t.tabs[name];
          return (
            <button
              key={name}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setTab(name);
                setFailed(false);
              }}
              className={`min-h-[54px] rounded-full border-2 px-[18px] text-[15px] leading-5 font-bold whitespace-nowrap ${FOCUS_RING} ${
                on
                  ? "border-primary bg-secondary text-on-secondary"
                  : "border-control bg-surface text-ink hover:border-control-hover"
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>

      {failed && <AlertBanner tone="danger">{t.actionFailed}</AlertBanner>}

      {state.status === "loading" ? (
        <LoadingList />
      ) : state.status === "failed" ? (
        <AlertBanner
          tone="danger"
          action={
            <button type="button" className={LINK} onClick={() => setAttempt((n) => n + 1)}>
              {dict.contentAdmin.content.retry}
            </button>
          }
        >
          {dict.notifications.loadFailed}
        </AlertBanner>
      ) : items.length === 0 ? (
        // Ola drew no empty page: the bell's own empty state
        <section className={`${CARD} flex flex-col items-center gap-2 px-4 py-10 text-center`}>
          <span
            aria-hidden="true"
            className="grid size-16 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary"
          >
            <BellIcon className="size-7" />
          </span>
          <p className="leading-6 font-bold text-ink">{dict.notifications.emptyTitle}</p>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {dict.notifications.childEmpty}
          </p>
        </section>
      ) : (
        <section className={`${CARD} p-2`}>
          <ul className="flex flex-col gap-2">
            {items.map((item) => (
              <li key={item.id}>
                <NoticeRow item={item} onOpen={() => void open(item)} />
              </li>
            ))}
          </ul>
          {state.inbox.next && (
            <div className="flex justify-center p-3">
              <button type="button" disabled={busy} className={LINK} onClick={() => void more()}>
                {dict.notifications.older}
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}

function countsOf(inbox: Inbox) {
  return { all: inbox.total ?? inbox.notifications.length, unread: inbox.unread };
}

/** Unread rows: a brand tint, a bold sentence and an 8px dot after the time. */
const UNREAD_ROW =
  "bg-[color-mix(in_srgb,var(--tibyan-primary)_20%,var(--tibyan-surface))] hover:bg-[color-mix(in_srgb,var(--tibyan-primary)_26%,var(--tibyan-surface))]";

/** One notice: its icon, the sentence and the line under it, then its age. */
function NoticeRow({ item, onOpen }: { item: ParentNotification; onOpen: () => void }) {
  const { dict, locale } = useI18n();
  const line = contentNoticeLine(item, locale);
  const title = item.title[locale];
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={item.read ? undefined : `${title}, ${dict.notifications.unreadLabel}`}
      className={`flex w-full items-start gap-3 rounded-2xl px-4 py-4 text-start ${FOCUS_RING} ${
        item.read ? "hover:bg-background" : UNREAD_ROW
      }`}
    >
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-full text-primary ${
          item.read
            ? "bg-secondary"
            : "bg-[color-mix(in_srgb,var(--tibyan-primary)_14%,transparent)]"
        }`}
      >
        <NoticeIcon type={item.type} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5 [overflow-wrap:anywhere]">
        <span className={`leading-6 text-ink ${item.read ? "font-medium" : "font-bold"}`}>
          {title}
        </span>
        {line && <span className="text-sm leading-5 font-medium text-ink-muted">{line}</span>}
      </span>
      <span className="flex shrink-0 items-center gap-3 text-sm leading-6 font-medium text-ink-muted">
        {ageText(locale, dict.notifications, new Date(item.createdAt), new Date())}
        {!item.read && <span aria-hidden="true" className="size-2 rounded-full bg-primary" />}
      </span>
    </button>
  );
}

function NoticeIcon({ type }: { type: ParentNotification["type"] }) {
  switch (contentNoticeIcon(type)) {
    case "rejected":
      return <CircleXIcon className="size-5" />;
    case "approved":
      return <CircleCheckIcon className="size-5" />;
    case "reported":
      return <TriangleAlertIcon className="size-5" />;
    case "live":
      return <GlobeIcon className="size-5" />;
    default:
      return <BellIcon className="size-5" />;
  }
}

/** Loading (438-197867): six rows of grey bars in the card. */
function LoadingList() {
  return (
    <section aria-hidden="true" className={`${CARD} p-2`}>
      <ul className="flex flex-col gap-2">
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index} className="flex items-start gap-3 px-4 py-4">
            <Skeleton className="size-10 shrink-0 rounded-full" />
            <span className="flex flex-1 flex-col gap-2.5 pt-1">
              <Skeleton className="h-3 w-1/4 rounded-full" />
              <Skeleton className="h-3 w-full rounded-full" />
              <Skeleton className="h-3 w-1/3 rounded-full" />
            </span>
            <Skeleton className="mt-1 h-3 w-16 shrink-0 rounded-full" />
          </li>
        ))}
      </ul>
    </section>
  );
}
