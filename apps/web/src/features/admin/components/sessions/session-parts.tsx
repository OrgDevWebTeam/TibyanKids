import { useState, useEffect } from "react";
import { AlertBanner, Skeleton } from "@tibyan/ui";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange } from "@/features/admin/utils/audit-format";
import { field } from "@/features/admin/components/customer-actions";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { PlayIcon, ChevronBackIcon, ChevronForwardIcon } from "@/shared/components/dashboard-icons";
import { openMeet } from "@/shared/utils/open-meet";
import { adminWatchUrl } from "@/shared/api/recording-api";
import { RecordingDialog } from "@/shared/components/recording-dialog";
import { VideoIcon } from "@/shared/components/session-icons";
import { openRoomAt } from "@/shared/api/sessions-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";

export const path = "/api/v1/admin/sessions";
export const tones = {
  live: "bg-success-tint text-success",
  upcoming: "bg-secondary text-on-secondary",
  completed: "bg-surface-muted",
  cancelled: "bg-danger-tint text-danger",
};
export type Item = {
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
export type Page = {
  items: Item[];
  filtered: number;
  total: number;
  pages: number;
  timeZone: string;
};
export type Detail = {
  session: Item;
  timeZone: string;
  activity: { event: "created" | "booked" | "teacherAccess" | "cancelled"; at: string }[];
};
export const empty = { title: "", teacher: "", state: "", page: 1 };
export const size = 8;
export const dot = " · ",
  slash = " / ",
  dash = "—";
export const panel = "rounded-card border border-line bg-surface p-6 space-y-4";
export const link = "font-bold text-primary underline " + FOCUS_RING;

const go =
  "inline-flex min-h-9 items-center gap-1.5 rounded-control bg-secondary px-3 py-1.5 text-sm font-bold whitespace-nowrap text-on-secondary hover:brightness-95 disabled:opacity-50 " +
  FOCUS_RING;

const control =
  "rounded-control p-2 font-bold text-primary disabled:opacity-40 aria-current:bg-secondary " +
  FOCUS_RING;

export function useData<T>(url: string, token: string) {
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

export function Badge({ row }: { row: Item }) {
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
export function Pager({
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
export function ChildrenCount({ row, onOpen }: { row: Item; onOpen: () => void }) {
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

export const showParents = () => {
  const heading = document.getElementById("session-parents");
  heading?.scrollIntoView({ block: "start" });
  heading?.focus({ preventScroll: true });
};

/**
 * The parents who booked, never the children: totals, a search and pages, so a group of a hundred
 * families reads as easily as one of three. A session has at most 100 seats, so they come at once.
 */
export function Parents({ row, token, jump }: { row: Item; token: string; jump: boolean }) {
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
export function SessionLink({ row, token }: { row: Item; token: string }) {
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
