import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Skeleton, AlertBanner } from "@tibyan/ui";
import { BellIcon, CheckIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { useI18n } from "@/i18n/locale-data";
import {
  listNotifications,
  markAllRead,
  markRead,
  type Inbox,
} from "@/features/notifications/notifications-api";
import { appendPage, groupByDay } from "@/features/notifications/inbox";
import { NotificationRow } from "../notification-row";
import { useReview, noticePath, noticeState } from "./review-layout";

const filters = ["all", "unread", "read"] as const;
type Filter = (typeof filters)[number];
const action =
  "inline-flex min-h-11 items-center gap-2 rounded-control px-3 font-bold text-primary hover:bg-secondary disabled:opacity-50 " +
  FOCUS_RING;

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.reviewAdmin;
  const { token, unread, lastId, version, refresh } = useReview();
  const [filter, setFilter] = useState<Filter>("all");
  const [inbox, setInbox] = useState<Inbox | null>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<"updated" | "failed">();
  useEffect(() => {
    let current = true;
    setInbox(undefined);
    void listNotifications(token, undefined, filter === "all" ? undefined : filter === "read").then(
      (result) => {
        if (current) setInbox(result.ok ? result.data : null);
      },
    );
    return () => {
      current = false;
    };
  }, [filter, version, token]);
  async function update(id?: string) {
    if (busy || (!id && !lastId)) return;
    setBusy(true);
    const result = id ? await markRead(token, id) : await markAllRead(token, lastId!);
    setBusy(false);
    setMessage(result.ok ? "updated" : "failed");
    if (result.ok) refresh();
  }
  async function more() {
    if (!inbox?.next || busy) return;
    setBusy(true);
    const result = await listNotifications(
      token,
      inbox.next,
      filter === "all" ? undefined : filter === "read",
    );
    setBusy(false);
    if (!result.ok) return setMessage("failed");
    setMessage(undefined);
    setInbox((current) =>
      current === inbox
        ? {
            ...result.data,
            notifications: appendPage(inbox.notifications, result.data.notifications),
          }
        : current,
    );
  }
  const groups = groupByDay(inbox?.notifications ?? [], new Date());
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t.inbox}</h1>
        <button
          className={action}
          disabled={busy || !lastId || !unread}
          onClick={() => void update()}
        >
          <CheckIcon className="size-5" />
          {dict.notifications.markAll}
        </button>
      </header>
      <section className="rounded-[20px] border border-line bg-surface p-4 shadow-sm sm:p-6">
        <div className="flex gap-2 border-b border-line pb-4">
          {filters.map((key) => (
            <button
              key={key}
              aria-pressed={filter === key}
              disabled={busy}
              className={
                "min-h-11 rounded-full px-4 font-bold " +
                FOCUS_RING +
                (filter === key
                  ? " bg-secondary text-on-secondary"
                  : " text-ink-muted hover:bg-background")
              }
              onClick={() => {
                setFilter(key);
                setMessage(undefined);
              }}
            >
              {t[key]}
              {key === "unread" && " (" + unread.toLocaleString(locale) + ")"}
            </button>
          ))}
        </div>
        {message && (
          <p
            role="status"
            className={"mt-3 " + (message === "failed" ? "text-danger" : "text-ink-muted")}
          >
            {t[message]}
          </p>
        )}
        {inbox === undefined ? (
          <Skeleton className="mt-5 h-44 w-full" />
        ) : inbox === null ? (
          <div className="mt-4">
            <AlertBanner tone="danger">{dict.notifications.loadFailed}</AlertBanner>
            <button className={action} onClick={refresh}>
              {t.retry}
            </button>
          </div>
        ) : !inbox.notifications.length ? (
          <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-ink-muted">
            <BellIcon className="size-9 text-primary" />
            {t.empty}
          </div>
        ) : (
          <>
            {(["today", "past"] as const).map(
              (group) =>
                groups[group].length > 0 && (
                  <div key={group}>
                    <h2 className="py-4 text-lg font-bold">{dict.notifications.groups[group]}</h2>
                    <ul className="flex flex-col gap-2">
                      {groups[group].map((item) => {
                        const path = noticePath(item);
                        return (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center gap-1 md:flex-nowrap"
                          >
                            <div className="min-w-0 flex-1 basis-full [overflow-wrap:anywhere]">
                              <NotificationRow
                                item={item}
                                today={group === "today"}
                                onOpen={() => {
                                  if (!item.read) void update(item.id);
                                }}
                              />
                            </div>
                            {path.startsWith("#") && (
                              <Link
                                className={action + " shrink-0 text-sm"}
                                to={"/" + locale + "/review" + path}
                                state={noticeState(item)}
                              >
                                {t.details}
                              </Link>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ),
            )}
            {inbox.next && (
              <button className={action + " mt-4"} disabled={busy} onClick={() => void more()}>
                {t.more}
              </button>
            )}
          </>
        )}
      </section>
    </>
  );
}
