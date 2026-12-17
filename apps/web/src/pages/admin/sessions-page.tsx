import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/components/page-title";
import { pageList, pageRange, shortId } from "@/features/admin/audit-format";
import { field } from "@/features/admin/customer-actions";
import { Avatar, FOCUS_RING } from "@/features/dashboard/parent-frame";
import {
  CalendarIcon,
  PlayIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
  InboxIcon,
} from "@/features/dashboard/dashboard-icons";
import { openMeet } from "@/features/sessions/open-meet";
import { openRoomAt } from "@/features/sessions/sessions-api";
import { useI18n } from "@/i18n/locale-data";
import { apiRequest } from "@/lib/api/client";
import { useSession } from "@/lib/session/session-store";

const path = "/api/v1/admin/sessions";
const tones = {
  live: "bg-success-tint text-success",
  upcoming: "bg-secondary text-on-secondary",
  completed: "bg-surface-muted",
  cancelled: "bg-danger-tint text-danger",
};
type Item = {
  id: string;
  teacher: string | null;
  title: string | null;
  type: "group" | "individual";
  state: keyof typeof tones;
  children: number;
  startsAt: string;
  minutes: number;
  meeting: "historical" | "scheduled" | "open" | "unavailable";
  recordingAvailable: boolean;
};
type Page = { items: Item[]; filtered: number; total: number; pages: number; timeZone: string };
type Detail = {
  session: Item;
  timeZone: string;
  activity: { event: "created" | "booked" | "teacherAccess" | "cancelled"; at: string }[];
};
const empty = { title: "", teacher: "", state: "", page: 1 };
const size = 8;
const dot = " · ",
  slash = " / ",
  dash = "—";
const panel = "rounded-card border border-line bg-surface p-6 space-y-4";
const link = "font-bold text-primary underline " + FOCUS_RING;
const control =
  "rounded-control p-2 font-bold text-primary disabled:opacity-40 aria-current:bg-secondary " +
  FOCUS_RING;

function useData<T>(url: string, token: string) {
  const [revision, set] = useState(0);
  const [loaded, save] = useState<{ url: string; revision: number; data: T | null }>();
  useEffect(() => {
    if (!url) return;
    let live = true;
    let timer = setTimeout(() => void load(), url.includes("?") ? 250 : 0);
    async function load() {
      const result = await apiRequest<T>(url, { token });
      if (!live) return;
      save({ url, revision, data: result.ok ? result.data : null });
      if (result.ok) timer = setTimeout(() => void load(), 60000);
    }
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [url, token, revision]);
  return {
    data: loaded?.url === url && loaded.revision === revision ? loaded.data : undefined,
    retry: () => set((n) => n + 1),
  };
}

function Badge({ row }: { row: Item }) {
  const t = useI18n().dict.admin.sessionMonitor;
  return (
    <span
      className={
        "inline-block rounded-control px-2 py-1 text-xs font-bold whitespace-nowrap " +
        tones[row.state]
      }
    >
      {t[row.state]}
    </span>
  );
}
function Links({ row, token }: { row: Item; token: string }) {
  const t = useI18n().dict.admin.sessionMonitor;
  const [failed, fail] = useState(false);
  const [busy, wait] = useState(false);
  async function historical(kind: "meeting" | "recording") {
    const tab = window.open("", "_blank");
    if (!tab) {
      fail(true);
      return;
    }
    tab.opener = null;
    wait(true);
    fail(false);
    try {
      const result = await apiRequest<{ url: string }>(path + "/" + row.id + "/links/" + kind, {
        token,
        method: "POST",
      });
      if (!result.ok) throw new Error();
      const url = new URL(result.data.url);
      if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        (kind === "meeting"
          ? !/^https:\/\/meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(url.href)
          : url.hostname === "meet.google.com")
      )
        throw new Error();
      tab.location.replace(url.href);
    } catch {
      tab.close();
      fail(true);
    } finally {
      wait(false);
    }
  }
  async function open() {
    wait(true);
    fail(false);
    try {
      fail(!(await openMeet(() => openRoomAt(token, path + "/" + row.id + "/room"))));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid justify-items-start gap-1 text-xs text-ink-muted">
      {row.state === "completed" && row.meeting === "historical" ? (
        <button disabled={busy} className={link} onClick={() => void historical("meeting")}>
          <CalendarIcon className="me-1 inline size-4" />
          {t.original}
        </button>
      ) : row.meeting === "open" ? (
        <button disabled={busy} className={link} onClick={() => void open()}>
          <CalendarIcon className="me-1 inline size-4" />
          {t.meeting}
        </button>
      ) : (
        <span>
          <CalendarIcon className="me-1 inline size-4" />
          {row.meeting === "scheduled" ? t.scheduled : t.unavailable}
        </span>
      )}
      {row.state === "completed" &&
        (row.recordingAvailable ? (
          <button disabled={busy} className={link} onClick={() => void historical("recording")}>
            <PlayIcon className="me-1 inline size-4" />
            {t.playback}
          </button>
        ) : (
          <span>
            <PlayIcon className="me-1 inline size-4" />
            {t.recording}
          </span>
        ))}
      {failed && (
        <span role="alert" className="text-danger">
          {t.failed}
        </span>
      )}
    </div>
  );
}

export function Component() {
  const session = useSession();
  if (
    session.status !== "signed-in" ||
    session.childLogin ||
    !session.account.roles.includes("platform_admin")
  )
    return null;
  return <Sessions key={session.account.userId} token={session.token} />;
}
function Sessions({ token }: { token: string }) {
  const { dict, locale } = useI18n();
  const { sessionMonitor: t, pages, customers, audit, staffModule } = dict.admin;
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const id =
    typeof state?.sessionKey === "string" &&
    /^[a-f0-9]{24}(_\d{4}-\d{2}-\d{2})?$/.test(state.sessionKey)
      ? state.sessionKey
      : "";
  const [filters, apply] = useState(empty);
  const { teacher, title, state: status, page } = filters;
  const params = new URLSearchParams({ page: String(page), limit: String(size) });
  if (teacher.trim()) params.set("teacher", teacher.trim());
  if (title.trim()) params.set("title", title.trim());
  if (status) params.set("state", status);
  const { data, retry } = useData<Page>(id ? "" : path + "?" + params, token);
  const detail = useData<Detail>(id ? path + "/" + id : "", token);
  const row = detail.data?.session;
  const n = (value: number) => value.toLocaleString(locale);
  const date = (value: string) =>
    new Date(value).toLocaleString(locale, {
      timeZone: id ? detail.data?.timeZone : data?.timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    });
  const chips = [teacher.trim(), title.trim(), status ? t[status as Item["state"]] : ""].filter(
    Boolean,
  );
  const range = pageRange(page, size, data?.filtered ?? 0);
  const error = (again: () => void) => (
    <AlertBanner tone="danger">
      <strong>{t.error}</strong>
      <button className={"ms-3 " + link} onClick={again}>
        {audit.retry}
      </button>
    </AlertBanner>
  );
  const clear = (
    <button className={link} onClick={() => apply(empty)}>
      {customers.clear}
    </button>
  );
  if (id)
    return (
      <>
        <PageTitle title={t.details} />
        <div>
          <button className={link} onClick={() => void navigate(-1)}>
            {pages.sessions}
          </button>
          {row && (
            <bdi>
              {dot}
              {row.title ?? t.unknown}
            </bdi>
          )}
        </div>
        {detail.data === null ? (
          error(detail.retry)
        ) : !row ? (
          <Skeleton className="h-64" />
        ) : (
          <>
            <header className="space-y-2">
              <h1 className="text-[2rem] font-bold break-words">
                <bdi>{row.title ?? t.unknown}</bdi>
              </h1>
              <Badge row={row} />
              {dot}
              {t[row.type]}
              {dot}
              {t.children} {n(row.children)}
            </header>
            <section className={panel}>
              <h2 className="text-lg font-bold">{t.details}</h2>
              <dl className="grid grid-cols-[32%_1fr] gap-4 text-sm">
                {[
                  [t.type, t[row.type]],
                  ...(row.type === "group" ? [[t.reference, shortId(row.id)]] : []),
                  [t.teacher, row.teacher ?? customers.unavailable],
                  [t.children, n(row.children)],
                  [t.date, date(row.startsAt) + " " + detail.data?.timeZone],
                  [t.duration, n(row.minutes) + " " + t.minutes],
                ].map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-ink-muted">{label}</dt>
                    <dd className="font-semibold break-words">
                      <bdi>{value}</bdi>
                    </dd>
                  </div>
                ))}
                <dt>{t.links}</dt>
                <dd>
                  <Links row={row} token={token} />
                </dd>
              </dl>
              <p className="text-xs text-ink-muted">{t.timing}</p>
            </section>
            <section className={panel}>
              <h2 className="text-lg font-bold">{staffModule.activity}</h2>
              {detail.data?.activity.map((event, i) => (
                <div key={i} className="text-sm">
                  <strong>{t[event.event]}</strong>
                  <p className="text-ink-muted">{date(event.at)}</p>
                </div>
              ))}
            </section>
          </>
        )}
      </>
    );
  return (
    <>
      <PageTitle title={pages.sessions} />
      <header>
        <h1 className="text-[2rem] font-bold">{pages.sessions}</h1>
        <p aria-live="polite" className="text-sm text-ink-muted">
          {data ? [n(data.filtered), n(data.total)].join(slash) : dash} {t.total}
          {dot}
          {t.timing}
        </p>
      </header>
      <div className="grid grid-cols-[2fr_2fr_1.3fr] gap-3 text-sm font-bold">
        {(["teacher", "title"] as const).map((key) => (
          <label key={key}>
            {t[key]}
            <input
              type="search"
              dir="auto"
              autoComplete="off"
              className={field}
              maxLength={100}
              placeholder={key === "teacher" ? t.teacherHint : t.titleHint}
              value={filters[key]}
              onChange={(e) => apply({ ...filters, [key]: e.target.value, page: 1 })}
            />
          </label>
        ))}
        <label>
          {t.state}
          <select
            className={field}
            value={status}
            onChange={(e) => apply({ ...filters, state: e.target.value, page: 1 })}
          >
            <option value="">{t.all}</option>
            {Object.keys(tones).map((key) => (
              <option key={key} value={key}>
                {t[key as Item["state"]]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {chips.map((v, i) => (
            <bdi
              key={i}
              className="max-w-full truncate rounded-full border border-primary bg-secondary px-3 py-2 text-on-secondary"
            >
              {v}
            </bdi>
          ))}
          {clear}
        </div>
      )}
      {data === null && error(retry)}
      {data?.filtered === 0 ? (
        <section className={panel + " grid justify-items-center py-14 text-center"}>
          <InboxIcon className="size-12 rounded-full bg-secondary p-2 text-primary" />
          <h2 className="text-lg font-bold">{chips.length ? t.empty : t.none}</h2>
          {chips.length > 0 && (
            <>
              <p>{t.hint}</p>
              <Button onClick={() => apply(empty)}>{customers.clear}</Button>
            </>
          )}
        </section>
      ) : (
        <section
          className="min-w-0 overflow-hidden rounded-card border border-line bg-surface text-sm"
          aria-busy={data === undefined}
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] max-lg:text-xs [&_td]:p-1.5 [&_td]:py-5 lg:[&_td]:p-3 lg:[&_td]:py-5 [&_th]:p-1.5 [&_th]:text-start lg:[&_th]:p-3">
              <thead className="bg-surface-muted text-xs text-ink-muted">
                <tr>
                  {[t.title, t.type, t.teacher, t.children, t.date, t.state, t.links].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data === undefined &&
                  Array.from({ length: size }, (_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 7 }, (_, j) => (
                        <td key={j}>
                          <Skeleton className="h-4 w-full" />
                        </td>
                      ))}
                    </tr>
                  ))}
                {data?.items.map((item) => (
                  <tr key={item.id} className="hover:bg-surface-muted">
                    <td>
                      <button
                        className={
                          "max-w-56 text-start font-bold break-words hover:underline " + FOCUS_RING
                        }
                        onClick={() => void navigate(pathname, { state: { sessionKey: item.id } })}
                      >
                        <bdi>{item.title ?? t.unknown}</bdi>
                      </button>
                    </td>
                    <td>{t[item.type]}</td>
                    <td>
                      <div className="flex items-center gap-2">
                        {item.teacher && <Avatar name={item.teacher} size="top" letters={2} />}
                        <bdi className="max-w-36 break-words">
                          {item.teacher ?? customers.unavailable}
                        </bdi>
                      </div>
                    </td>
                    <td>{n(item.children)}</td>
                    <td>
                      <time dateTime={item.startsAt}>{date(item.startsAt)}</time>
                    </td>
                    <td>
                      <Badge row={item} />
                    </td>
                    <td>
                      <Links row={item} token={token} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data && (
            <nav className="flex flex-wrap items-center gap-1 p-4" aria-label={audit.pagesLabel}>
              <bdi className="me-auto">
                {[n(range.from), n(range.to)].join("–") + slash + n(data.filtered)}
              </bdi>
              <button
                className={control}
                disabled={page <= 1}
                aria-label={audit.previous}
                onClick={() => apply({ ...filters, page: page - 1 })}
              >
                <ChevronBackIcon className="size-4 rtl:rotate-180" />
              </button>
              {pageList(page, data.pages).map((p, i) =>
                p === "gap" ? (
                  <span key={"gap" + i}>{dash}</span>
                ) : (
                  <button
                    key={p}
                    className={control}
                    aria-current={p === page ? "page" : undefined}
                    onClick={() => apply({ ...filters, page: p })}
                  >
                    {n(p)}
                  </button>
                ),
              )}
              <button
                className={control}
                disabled={page >= data.pages}
                aria-label={audit.next}
                onClick={() => apply({ ...filters, page: page + 1 })}
              >
                <ChevronForwardIcon className="size-4 rtl:rotate-180" />
              </button>
            </nav>
          )}
        </section>
      )}
    </>
  );
}
