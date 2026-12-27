import { useState, useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange } from "@/features/admin/utils/audit-format";
import { field } from "@/features/admin/components/customer-actions";
import { Avatar, FOCUS_RING } from "@/shared/components/parent-frame";
import {
  PlayIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
  InboxIcon,
} from "@/shared/components/dashboard-icons";
import { openMeet } from "@/shared/utils/open-meet";
import { adminWatchUrl } from "@/shared/api/recording-api";
import { RecordingDialog } from "@/shared/components/recording-dialog";
import { VideoIcon } from "@/shared/components/session-icons";
import { openRoomAt } from "@/shared/api/sessions-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";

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
const go =
  "inline-flex min-h-9 items-center gap-1.5 rounded-control bg-secondary px-3 py-1.5 text-sm font-bold whitespace-nowrap text-on-secondary hover:brightness-95 disabled:opacity-50 " +
  FOCUS_RING;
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
type Parent = { id: string | null; name: string | null; email: string | null; children: number };

/** The pages of a table, and which rows of how many are shown. */
function Pager({
  page,
  pages,
  total,
  onPage,
}: {
  page: number;
  pages: number;
  total: number;
  onPage: (page: number) => void;
}) {
  const { dict, locale } = useI18n();
  const { audit } = dict.admin;
  const n = (value: number) => value.toLocaleString(locale);
  const range = pageRange(page, size, total);
  return (
    <nav className="flex flex-wrap items-center gap-1 p-4" aria-label={audit.pagesLabel}>
      <bdi className="me-auto">{[n(range.from), n(range.to)].join("–") + slash + n(total)}</bdi>
      <button
        className={control}
        disabled={page <= 1}
        aria-label={audit.previous}
        onClick={() => onPage(page - 1)}
      >
        <ChevronBackIcon className="size-4" />
      </button>
      {pageList(page, pages).map((p, i) =>
        p === "gap" ? (
          <span key={"gap" + i}>{dash}</span>
        ) : (
          <button
            key={p}
            className={control}
            aria-current={p === page ? "page" : undefined}
            onClick={() => onPage(p)}
          >
            {n(p)}
          </button>
        ),
      )}
      <button
        className={control}
        disabled={page >= pages}
        aria-label={audit.next}
        onClick={() => onPage(page + 1)}
      >
        <ChevronForwardIcon className="size-4" />
      </button>
    </nav>
  );
}

/** How many children have a place; pressed, it goes to the parents who booked. */
function ChildrenCount({ row, onOpen }: { row: Item; onOpen: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.sessionMonitor;
  const count = row.children.toLocaleString(locale);
  if (row.children === 0) return <>{count}</>;
  return (
    <button
      className={link}
      aria-label={t.whoBooked + ": " + (row.title ?? t.unknown) + ", " + count}
      onClick={onOpen}
    >
      {count}
    </button>
  );
}

const showParents = () => {
  const heading = document.getElementById("session-parents");
  heading?.scrollIntoView({ block: "start" });
  heading?.focus({ preventScroll: true });
};

/**
 * The parents who booked, never the children: totals, a search and pages, so a group of a hundred
 * families reads as easily as one of three. A session has at most 100 seats, so they come at once.
 */
function Parents({ row, token, jump }: { row: Item; token: string; jump: boolean }) {
  const { dict, locale } = useI18n();
  const { sessionMonitor: t, customers, audit } = dict.admin;
  const { data, retry } = useData<{ seats: number | null; parents: Parent[] }>(
    path + "/" + row.id + "/parents",
    token,
  );
  const [search, setSearch] = useState("");
  const [wanted, setPage] = useState(1);
  useEffect(() => {
    if (jump) showParents();
  }, [jump]);
  const n = (value: number) => value.toLocaleString(locale);
  const parents = data?.parents ?? [];
  const asked = search.trim().toLowerCase();
  const found = parents.filter((parent) =>
    [parent.name, parent.email].some((text) => text?.toLowerCase().includes(asked)),
  );
  const shown = asked ? found : parents;
  const pages = Math.ceil(shown.length / size);
  const page = Math.min(wanted, Math.max(1, pages));
  const booked = parents.reduce((sum, parent) => sum + parent.children, 0);
  const totals = [
    [t.parentsTotal, n(parents.length)],
    [t.childrenTotal, n(booked)],
    ...(data?.seats ? [[t.seatsTaken, n(booked) + slash + n(data.seats)]] : []),
  ];
  return (
    <section
      aria-labelledby="session-parents"
      className="overflow-hidden rounded-card border border-line bg-surface text-sm"
    >
      <div className="flex flex-wrap items-end justify-between gap-4 p-6">
        <div className="space-y-3">
          <h2
            id="session-parents"
            tabIndex={-1}
            className="scroll-mt-28 text-lg font-bold focus:outline-none"
          >
            {t.whoBooked}
          </h2>
          {data && parents.length > 0 && (
            <dl className="flex flex-wrap gap-x-8 gap-y-2">
              {totals.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-ink-muted">{label}</dt>
                  <dd className="text-lg font-bold">
                    <bdi>{value}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
        {/* One page needs no search */}
        {parents.length > size && (
          <label className="w-full max-w-72 font-bold">
            {t.findParent}
            <input
              type="search"
              dir="auto"
              autoComplete="off"
              className={field}
              maxLength={100}
              placeholder={t.findParentHint}
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </label>
        )}
      </div>
      {data === null ? (
        <div className="px-6 pb-6">
          <AlertBanner tone="danger">
            {t.parentsFailed}
            <button className={"ms-3 " + link} onClick={retry}>
              {audit.retry}
            </button>
          </AlertBanner>
        </div>
      ) : !data ? (
        <div aria-busy="true" className="px-6 pb-6">
          <Skeleton className="h-24 w-full" />
        </div>
      ) : shown.length === 0 ? (
        <p role="status" className="px-6 pb-6 text-ink-muted">
          {asked ? t.noParentFound : t.nobodyBooked}
        </p>
      ) : (
        <>
          <ResizableTable
            name="session-parents"
            className="w-full min-w-[480px] [&_td]:px-6 [&_td]:py-3 [&_th]:px-6 [&_th]:py-3 [&_th]:text-start"
          >
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                {[t.parent, t.email, t.childrenTotal].map((heading) => (
                  <th key={heading}>{heading}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {shown.slice((page - 1) * size, page * size).map((parent, i) => (
                <tr key={parent.id ?? i} className="hover:bg-surface-muted">
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar name={parent.name || parent.email || dash} size="top" letters={2} />
                      <bdi className="font-bold [overflow-wrap:anywhere]">
                        {parent.name || customers.unavailable}
                      </bdi>
                    </div>
                  </td>
                  <td className="text-ink-muted">
                    <bdi className="[overflow-wrap:anywhere]">{parent.email ?? dash}</bdi>
                  </td>
                  <td className="font-bold">{n(parent.children)}</td>
                </tr>
              ))}
            </tbody>
          </ResizableTable>
          {pages > 1 && <Pager page={page} pages={pages} total={shown.length} onPage={setPage} />}
        </>
      )}
    </section>
  );
}

/**
 * The one way into a session: Open its Google Meet while it is live or still to come, View the
 * teacher's recording once it is over, and nothing when it was cancelled.
 */
function SessionLink({ row, token }: { row: Item; token: string }) {
  const { dict } = useI18n();
  const t = dict.admin.sessionMonitor;
  const past = dict.sessions.past;
  const [failed, fail] = useState(false);
  const [busy, wait] = useState(false);
  const [watching, watch] = useState(false);
  const [url, setUrl] = useState<string | null>(null);
  const title = row.title ?? t.unknown;

  async function open() {
    wait(true);
    fail(false);
    try {
      fail(!(await openMeet(() => openRoomAt(token, path + "/" + row.id + "/room"))));
    } finally {
      wait(false);
    }
  }
  async function view() {
    fail(false);
    watch(true);
    const result = await adminWatchUrl(token, row.id);
    if (result.ok) setUrl(result.data);
    else fail(true);
  }

  if (row.state === "cancelled") return <span className="text-ink-muted">{dash}</span>;
  if (row.state === "completed")
    return row.recordingAvailable ? (
      <>
        <button className={go} aria-label={t.view + ": " + title} onClick={() => void view()}>
          <PlayIcon className="size-4" />
          {t.view}
        </button>
        <RecordingDialog
          open={watching}
          title={title}
          closeLabel={past.close}
          t={past}
          url={url}
          failed={failed}
          onFailed={() => fail(true)}
          note={t.watchNote}
          onClose={() => {
            watch(false);
            // A new link next time: this one stops working after a few hours
            setUrl(null);
          }}
        />
      </>
    ) : (
      <span className="text-xs text-ink-muted">{t.recording}</span>
    );
  if (row.meeting === "unavailable")
    return <span className="text-xs text-ink-muted">{t.unavailable}</span>;
  return (
    <div className="grid justify-items-start gap-1">
      <button
        className={go}
        disabled={busy}
        aria-label={t.open + ": " + title}
        onClick={() => void open()}
      >
        <VideoIcon className="size-4" />
        {t.open}
      </button>
      {failed && (
        <span role="alert" className="text-xs text-danger">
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
                  [t.reference, row.id],
                  [t.teacher, row.teacher ?? customers.unavailable],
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
                <dt className="text-ink-muted">{t.children}</dt>
                <dd>
                  <ChildrenCount row={row} onOpen={showParents} />
                </dd>
                <dt className="text-ink-muted">{t.links}</dt>
                <dd>
                  <SessionLink row={row} token={token} />
                </dd>
              </dl>
              <p className="text-xs text-ink-muted">{t.timing}</p>
            </section>
            <Parents key={row.id} row={row} token={token} jump={state?.parents === true} />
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
          <ResizableTable
            name="sessions"
            className="w-full min-w-[620px] max-lg:text-xs [&_td]:p-1.5 [&_td]:py-5 lg:[&_td]:p-3 lg:[&_td]:py-5 [&_th]:p-1.5 [&_th]:text-start lg:[&_th]:p-3"
          >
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
                  <td>
                    <ChildrenCount
                      row={item}
                      onOpen={() =>
                        void navigate(pathname, { state: { sessionKey: item.id, parents: true } })
                      }
                    />
                  </td>
                  <td>
                    <time dateTime={item.startsAt}>{date(item.startsAt)}</time>
                  </td>
                  <td>
                    <Badge row={item} />
                  </td>
                  <td>
                    <SessionLink row={item} token={token} />
                  </td>
                </tr>
              ))}
            </tbody>
          </ResizableTable>
          {data && (
            <Pager
              page={page}
              pages={data.pages}
              total={data.filtered}
              onPage={(next) => apply({ ...filters, page: next })}
            />
          )}
        </section>
      )}
    </>
  );
}
