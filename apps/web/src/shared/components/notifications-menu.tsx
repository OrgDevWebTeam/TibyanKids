import { Skeleton } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router";
import { BellIcon } from "./dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import {
  type ParentNotification,
  listNotifications,
  markAllRead,
  markRead,
} from "@/shared/api/notifications-api";
import { NotificationRow } from "./notification-row";

// The bell's dropdown in the top bar (parent and teacher): the newest notices, opened in place.
// tibyan v2 "10 · Notifications" (content admin, "Notifications dropdown" 215:164058): 420px,
// 20px radius, border/subtle, Elevation/3, 16/8/12/8 padding; the head (H4 and "Mark all as
// read"), the rows 8px apart with their age ("10 min ago"), and "See more" to the Notifications
// page (the history). It sits right under the top bar (the 48px bell, 12px, the bar's 1px border)
// and reaches 16px past the bell. Opening a notice marks it read.

const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
/** Link (LinkButton): Latin/Link 16/24 bold, underlined 2px at 3px, radius/sm, 4px sides. */
const LINK = `inline-flex min-h-6 items-center rounded-sm px-1 text-base leading-6 font-bold text-link underline decoration-2 underline-offset-[3px] hover:bg-background active:bg-secondary disabled:opacity-60 ${FOCUS_RING}`;

const MENU_ROWS = 4;

type State =
  { status: "idle" | "loading" | "failed" } | { status: "ready"; items: ParentNotification[] };

type MenuProps = {
  /** The parent's children, named in their notices. */
  kids?: { id: string; name: string }[];
  /** The unread count the page already knows, for the dot before the list loads. */
  unread?: number;
  /** A later count of the inbox, a new object each time, for notices that come meanwhile. */
  counted?: { unread: number } | undefined;
  /** The history page ("View all"); missing while the area has none. */
  historyPath?: string;
  /** Takes the user to a notice's place (such as a weekly report); true when it did, to close the menu. */
  onOpenItem?: (item: ParentNotification) => boolean;
  /** A row of its own for a notice (the lesson about to start), shown before the others. */
  specialRow?: (item: ParentNotification, onRead: () => void) => ReactNode;
  /** The notice the menu opens by itself for, once; undefined opens nothing. */
  openFor?: string;
  /** Something was read: the page may count again. */
  onRead?: () => void;
  /** The empty list's line, where the area's notices differ from the parent's. */
  emptyBody?: string;
  /** The bell's own look: the top bar's glass circle. */
  bulkRead?: boolean;
  buttonClassName: string;
};

/** The bell and its latest notifications. */
export function NotificationsMenu({
  kids,
  unread = 0,
  counted,
  historyPath,
  onOpenItem,
  specialRow,
  openFor,
  onRead,
  emptyBody,
  buttonClassName,
  bulkRead,
}: MenuProps) {
  const { dict, locale } = useI18n();
  const t = dict.notifications;
  const label = dict.dashboard.parentPages.notifications;
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<State>({ status: "idle" });
  const [count, setCount] = useState(unread);
  const [busy, setBusy] = useState(false);
  const panelId = useId();
  const titleId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // The page's count wins when it reads it again (after the history page marks some read).
  useEffect(() => setCount(unread), [unread]);
  useEffect(() => {
    if (counted) setCount(counted.unread);
  }, [counted]);

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState({ status: "loading" });
    const inbox = await listNotifications(session.token);
    if (!inbox.ok) return setState({ status: "failed" });
    setCount(inbox.data.unread);
    setState({ status: "ready", items: inbox.data.notifications });
  }, []);

  useEffect(() => {
    if (openFor) setOpen(true);
  }, [openFor]);

  // Every opening reads the inbox again: new notices arrive while the page stays open.
  useEffect(() => {
    if (open) void load();
  }, [open, load, openFor]);

  // Escape or a click outside closes the menu; Escape puts focus back on the bell.
  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function openItem(item: ParentNotification) {
    if (onOpenItem?.(item)) setOpen(false);
    const session = getSession();
    if (item.read || session.status !== "signed-in") return;
    const result = await markRead(session.token, item.id);
    if (result.ok) showRead(item);
    else if (bulkRead) setState({ status: "failed" });
  }

  function showRead(item: ParentNotification) {
    setState((current) =>
      current.status === "ready"
        ? {
            ...current,
            items: current.items.map((n) => (n.id === item.id ? { ...n, read: true } : n)),
          }
        : current,
    );
    setCount((value) => Math.max(0, value - 1));
    onRead?.();
  }

  async function markAll() {
    const session = getSession();
    if (state.status !== "ready" || session.status !== "signed-in") return;
    setBusy(true);
    if (bulkRead && state.items[0]) {
      const result = await markAllRead(session.token, state.items[0].id);
      setBusy(false);
      if (!result.ok) return setState({ status: "failed" });
      await load();
      onRead?.();
      return;
    }
    // Other areas keep their loaded-page behavior.
    const unreadItems = state.items.filter((item) => !item.read);
    await Promise.all(unreadItems.map((item) => markRead(session.token, item.id)));
    setBusy(false);
    await load();
    onRead?.();
  }

  const items = state.status === "ready" ? state.items : [];
  // The design shows the newest four and "See more"; an area without the history page (the
  // teacher's, not built yet) keeps them all, scrolling.
  const special = new Map(
    items.flatMap((item) => {
      const row = specialRow?.(item, () => showRead(item));
      return row ? [[item.id, row] as const] : [];
    }),
  );
  const ordered = [
    ...items.filter((item) => special.has(item.id)),
    ...items.filter((item) => !special.has(item.id)),
  ];
  const rows = historyPath ? ordered.slice(0, MENU_ROWS) : ordered;
  // The rows' ages count from when the list was drawn; every opening reads the inbox again.
  const now = new Date();

  return (
    <div ref={wrapper} className="lg:relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={
          count > 0
            ? `${label}, ${dict.dashboard.unreadNotifications.replace("{count}", String(count))}`
            : label
        }
        onClick={() => setOpen((value) => !value)}
        className={`relative ${buttonClassName}`}
      >
        <BellIcon />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute end-2 top-2 size-2.5 rounded-full bg-[#ff7a59] ring-2 ring-surface"
          />
        )}
      </button>
      <section
        id={panelId}
        hidden={!open}
        aria-labelledby={titleId}
        className="fixed inset-x-4 top-[72px] z-40 flex max-h-[calc(100dvh-88px)] flex-col gap-1 rounded-[20px] border border-line bg-surface px-2 pt-4 pb-3 shadow-[0_12px_24px_-4px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent),0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] lg:absolute lg:inset-x-auto lg:-end-4 lg:top-full lg:mt-[13px] lg:max-h-[calc(100dvh-96px)] lg:w-[420px]"
      >
        <div className="flex items-center justify-between gap-3 px-3 pb-2">
          <h2 id={titleId} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
            {t.title}
          </h2>
          {(bulkRead ? count > 0 && items.length > 0 : items.some((item) => !item.read)) && (
            <button type="button" disabled={busy} onClick={() => void markAll()} className={LINK}>
              {t.markAll}
            </button>
          )}
        </div>

        {(state.status === "loading" || state.status === "idle") && (
          <div aria-busy="true" className="flex flex-col gap-2 p-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}

        {state.status === "failed" && (
          <div role="alert" className="flex flex-col items-start gap-2 px-2 pb-2">
            <p className="leading-6 font-medium text-ink">{t.loadFailed}</p>
            <button type="button" onClick={() => void load()} className={LINK}>
              {dict.common.retry}
            </button>
          </div>
        )}

        {state.status === "ready" && items.length === 0 && (
          // Notifications · Empty, smaller: the bell bubble, the title and its line.
          <div className="flex flex-col items-center gap-2 px-4 py-6 text-center">
            <span
              aria-hidden="true"
              className="grid size-16 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary"
            >
              <BellIcon className="size-7" />
            </span>
            <p className="leading-6 font-bold text-ink">{t.emptyTitle}</p>
            <p className="text-sm leading-[22px] font-medium text-ink-muted">
              {emptyBody ?? t.emptyBody}
            </p>
          </div>
        )}

        {rows.length > 0 && (
          <ul className="-mx-1 flex min-h-0 flex-col gap-2 overflow-y-auto px-1">
            {rows.map((item) => (
              <li key={item.id}>
                {special.get(item.id) ?? (
                  <NotificationRow
                    item={item}
                    now={now}
                    childName={kids?.find((kid) => kid.id === item.childId)?.name}
                    onOpen={() => void openItem(item)}
                  />
                )}
              </li>
            ))}
          </ul>
        )}

        {historyPath && (
          <div className="flex justify-center pt-2">
            <Link to={`/${locale}/${historyPath}`} onClick={() => setOpen(false)} className={LINK}>
              {t.seeMore}
            </Link>
          </div>
        )}
      </section>
    </div>
  );
}
