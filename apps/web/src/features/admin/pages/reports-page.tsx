import { useState, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, Dialog, Skeleton, buttonClasses } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange, shortId } from "@/features/admin/utils/audit-format";
import { field } from "@/features/admin/components/customer-actions";
import { changed, useFlagsData, type Person } from "@/features/admin/components/support-flags";
import {
  BellIcon,
  CheckIcon,
  ChevronBackIcon,
  ChevronDownIcon,
  ChevronForwardIcon,
  CircleCheckIcon,
  CircleXIcon,
  ClockIcon,
  CloseIcon,
  GraduationCapIcon,
  InboxIcon,
  LoaderCircleIcon,
  LockIcon,
  SearchIcon,
  TriangleAlertIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/parent-frame";
import { type TeacherProblemType } from "@/shared/utils/report-form";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";

// The Platform Admin's reports about the app (docs/contracts/admin-reports.md). It lists
// every report. Those about content are the Review Admin's to decide, so they are only read here.

const path = "/api/v1/admin/reports";
const size = 6;
const periods = ["7", "30", "90"] as const;
const statuses = ["new", "in_progress", "resolved", "dismissed"] as const;
const NOTE_MAX = 500;
type State = (typeof statuses)[number];
type Row = {
  id: string;
  reference: string | null;
  /** null: the account was deleted. */
  reporter: Person | null;
  /** "child": sent from the child's login, with the parent's account. */
  reporterRole: string | null;
  subject: string | null;
  type: TeacherProblemType | "content";
  /** false: the Review Admin decides it. */
  manageable: boolean;
  problem: string | null;
  status: State;
  createdAt: string;
  assignedTo: Person | null;
};
type Numbers = {
  total: number;
  new: number;
  inProgress: number;
  resolved: number;
  medianMs: number | null;
};
type ReportsPage = {
  items: Row[];
  total: number;
  pages: number;
  metrics: { current: Numbers; before: Numbers | null };
};
type Activity = {
  kind: "received" | "assigned" | "resolved" | "dismissed";
  at: string;
  by?: string | null;
  to?: string | null;
};
type Detail = {
  report: Row & {
    version: number;
    description: string | null;
    reason: "inappropriate" | "incorrect" | "not_for_age" | "other" | null;
    note: string | null;
    activity: Activity[];
  };
  owners: Person[];
};
/** What was just closed, for the banner over the list. */
type Closed = { reference: string | null; status: State; notified: boolean };

const empty = { days: "30", search: "", role: "", status: "", page: 1 };
const panel =
  "min-w-0 space-y-4 rounded-card border border-line bg-surface p-5 [overflow-wrap:anywhere]";
const link = "font-bold text-primary underline " + FOCUS_RING;
const tool =
  "rounded-control px-3 py-2 font-bold text-primary disabled:opacity-50 aria-[current=page]:bg-secondary " +
  FOCUS_RING;
const dash = "—",
  dot = " · ",
  gap = "…",
  crumb = " › ";

function useText() {
  const { dict, locale } = useI18n();
  const admin = dict.admin;
  const t = admin.reports;
  return {
    t,
    admin,
    reasons: dict.reviewAdmin,
    locale,
    n: (value: number) => value.toLocaleString(locale),
    name: (person: Person | null) =>
      person ? (person.name ?? shortId(person.id)) : admin.flags.unassigned,
    role: (value: string | null) =>
      admin.audit.roles[value as keyof typeof admin.audit.roles] ?? admin.customers.unavailable,
    type: (report: Row) => (report.type === "other" && report.problem) || t.types[report.type],
    time: (at: string) =>
      new Date(at).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }),
  };
}

/** "Today", "Yesterday", then the day and month. */
function day(at: string, locale: string) {
  const midnight = (date: Date) => new Date(date).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(new Date(at)) - midnight(new Date())) / 86_400_000);
  return days === 0 || days === -1
    ? new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day")
    : new Date(at).toLocaleDateString(locale, { day: "numeric", month: "short" });
}

/** "1.5 days", in the largest unit that gives at least one. */
function duration(ms: number, locale: string) {
  const [unit, length] =
    ms >= 86_400_000
      ? (["day", 86_400_000] as const)
      : ms >= 3_600_000
        ? (["hour", 3_600_000] as const)
        : (["minute", 60_000] as const);
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit,
    unitDisplay: "long",
    maximumFractionDigits: 1,
  }).format(ms / length);
}

export function Component() {
  const session = useSession();
  if (
    session.status !== "signed-in" ||
    session.childLogin ||
    !session.account.roles.includes("platform_admin")
  )
    return null;
  return <Reports key={session.account.userId} token={session.token} />;
}

function Reports({ token }: { token: string }) {
  const { t, admin, locale, n, name, type } = useText();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const id =
    typeof state?.reportId === "string" && /^[a-f0-9]{24}$/i.test(state.reportId)
      ? state.reportId
      : null;
  const [closed, announce] = useState<Closed>();
  const [filters, set] = useState(empty);
  const { days, search, status, page } = filters;
  const params = new URLSearchParams({ days, page: String(page), limit: String(size) });
  if (search.trim()) params.set("search", search.trim());
  if (filters.role) params.set("role", filters.role);
  if (status) params.set("status", status);
  const { data, reload } = useFlagsData<ReportsPage>(
    id ? "" : path + "?" + params,
    token,
    search ? 250 : 0,
  );
  function update(change: Partial<typeof empty>) {
    set({ ...filters, page: 1, ...change });
    announce(undefined);
  }
  if (id)
    return (
      <Report
        key={id}
        id={id}
        token={token}
        done={(result) => {
          // The next report may leave this page empty
          set({ ...filters, page: 1 });
          announce(result);
          changed();
          void navigate(pathname, { replace: true });
        }}
      />
    );
  const filtered = !!(search.trim() || filters.role || status);
  const range = pageRange(page, size, data?.total ?? 0);
  const quiet = data && !filtered && data.total === 0;
  return (
    <>
      <PageTitle title={admin.pages.reported} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[2rem] font-bold">{admin.pages.reported}</h1>
          <p className="text-sm text-ink-muted">{quiet ? t.quiet : t.subtitle}</p>
        </div>
        <label className="w-full text-sm font-bold sm:w-64">
          {admin.overview.period}
          <select className={field} value={days} onChange={(e) => update({ days: e.target.value })}>
            {periods.map((key) => (
              <option key={key} value={key}>
                {admin.audit.ranges[key]}
              </option>
            ))}
          </select>
        </label>
      </header>
      {closed && (
        <AlertBanner
          tone="success"
          title={
            (closed.reference ?? "") +
            " " +
            (closed.status === "resolved" ? t.resolvedTitle : t.dismissedTitle)
          }
        >
          {closed.status === "resolved" ? t.resolvedHelp : t.dismissedHelp}{" "}
          {closed.notified ? t.notified : t.notNotified}
        </AlertBanner>
      )}
      <Kpis metrics={data?.metrics} loading={data === undefined} />
      <div className="grid grid-cols-2 gap-3 text-sm font-bold lg:grid-cols-[4fr_1fr_1fr]">
        <label className="col-span-2 lg:col-span-1">
          {admin.customers.search}
          <span className="relative block">
            <SearchIcon className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              className={field + " ps-10"}
              type="search"
              value={search}
              autoComplete="off"
              maxLength={100}
              placeholder={t.search}
              onChange={(e) => update({ search: e.target.value })}
            />
          </span>
        </label>
        <label>
          {t.reporter}
          <select
            className={field}
            value={filters.role}
            onChange={(e) => update({ role: e.target.value })}
          >
            <option value="">{t.anyRole}</option>
            <option value="parent">{admin.audit.roles.parent}</option>
            <option value="teacher">{admin.audit.roles.teacher}</option>
          </select>
        </label>
        <label>
          {admin.customers.status}
          <select
            className={field}
            value={status}
            onChange={(e) => update({ status: e.target.value })}
          >
            <option value="">{t.every}</option>
            <option value="active">{t.active}</option>
            {statuses.map((key) => (
              <option key={key} value={key}>
                {t[key]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {data === null ? (
        <AlertBanner tone="danger">
          {t.error}
          <button className={"ms-3 " + link} onClick={reload}>
            {admin.audit.retry}
          </button>
        </AlertBanner>
      ) : data?.total === 0 ? (
        <section className={panel + " grid justify-items-center py-16 text-center"}>
          <InboxIcon className="size-20 rounded-full bg-secondary p-5 text-primary" />
          <h2 className="text-lg font-bold">{filtered ? t.noMatch : t.empty}</h2>
          {filtered ? (
            <button className={link} onClick={() => update({ search: "", role: "", status: "" })}>
              {admin.customers.clear}
            </button>
          ) : (
            <p className="max-w-60 text-sm text-ink-muted">{t.emptyHelp}</p>
          )}
        </section>
      ) : (
        <section
          className="min-w-0 overflow-hidden rounded-card border border-line bg-surface text-sm"
          aria-busy={!data}
        >
          <ResizableTable
            name="reports"
            className="w-full min-w-[980px] max-lg:text-xs [&_td]:px-2 [&_td]:py-4 lg:[&_td]:px-4 [&_th]:px-2 [&_th]:py-3 [&_th]:text-start lg:[&_th]:px-4"
          >
            <thead className="bg-surface-muted text-xs text-ink-muted">
              <tr>
                {[
                  t.reporter,
                  t.subject,
                  t.type,
                  admin.flags.date,
                  admin.customers.status,
                  t.assigned,
                ].map((label) => (
                  <th key={label}>{label}</th>
                ))}
                <th>
                  <span className="sr-only">{admin.staffModule.details}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {!data &&
                Array.from({ length: size }, (_, i) => (
                  <tr key={i}>
                    <td colSpan={7}>
                      <Skeleton className="h-7" />
                    </td>
                  </tr>
                ))}
              {data?.items.map((row) => (
                <tr key={row.id} className="hover:bg-surface-muted">
                  <td>
                    <Reporter report={row} />
                  </td>
                  <td className="max-w-64 font-bold break-words">
                    <bdi>{row.subject ?? t.removed}</bdi>
                  </td>
                  <td className="max-w-40 break-words">
                    <bdi>{type(row)}</bdi>
                  </td>
                  <td className="whitespace-nowrap">
                    <time dateTime={row.createdAt} className="inline-block first-letter:uppercase">
                      {day(row.createdAt, locale)}
                    </time>
                  </td>
                  <td>
                    <Chip status={row.status} />
                  </td>
                  <td className="max-w-32 break-words">
                    <bdi>{row.manageable ? name(row.assignedTo) : admin.customers.reviewer}</bdi>
                  </td>
                  <td>
                    <button
                      className={buttonClasses("secondary") + " !min-h-10 !px-4 !py-1"}
                      aria-label={
                        admin.staffModule.details + " " + (row.reference ?? row.subject ?? "")
                      }
                      onClick={() => {
                        announce(undefined);
                        void navigate(pathname, { state: { reportId: row.id } });
                      }}
                    >
                      {admin.staffModule.details}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </ResizableTable>
          {data && (
            <nav
              aria-label={admin.audit.pagesLabel}
              className="flex flex-wrap items-center gap-1 p-3"
            >
              <span className="me-auto text-ink-muted">
                {t.showing} <bdi>{[n(range.from), n(range.to)].join("–")}</bdi> {t.of}{" "}
                {n(data.total)}
              </span>
              <button
                className={tool}
                disabled={page <= 1}
                aria-label={admin.audit.previous}
                onClick={() => update({ page: page - 1 })}
              >
                <ChevronBackIcon className="size-4" />
              </button>
              {pageList(page, data.pages).map((item, i) =>
                item === "gap" ? (
                  <span key={"gap" + i}>{gap}</span>
                ) : (
                  <button
                    key={item}
                    className={tool}
                    aria-current={item === page ? "page" : undefined}
                    onClick={() => update({ page: item })}
                  >
                    {n(item)}
                  </button>
                ),
              )}
              <button
                className={tool}
                disabled={page >= data.pages}
                aria-label={admin.audit.next}
                onClick={() => update({ page: page + 1 })}
              >
                <ChevronForwardIcon className="size-4" />
              </button>
            </nav>
          )}
        </section>
      )}
    </>
  );
}

/** The account that reported: its name, its whole id, and its role. Never anything of the child. */
function Reporter({ report }: { report: Row }) {
  const { t, admin, role } = useText();
  const { reporter, reporterRole } = report;
  const child = reporterRole === "child";
  return (
    <div className="flex items-start gap-2">
      <RoleIcon role={reporterRole} />
      <div className="min-w-0 font-normal">
        <span className="block font-bold [overflow-wrap:anywhere]">
          <bdi>{reporter ? (reporter.name ?? admin.customers.unavailable) : t.deletedAccount}</bdi>
        </span>
        {reporter && (
          <bdi className="block text-xs whitespace-nowrap text-ink-muted tabular-nums select-all in-data-resized:whitespace-normal">
            {reporter.id}
          </bdi>
        )}
        <span className="block text-xs text-ink-muted">
          {role(child ? "parent" : reporterRole)}
          {child && dot + t.throughChild}
        </span>
      </div>
    </div>
  );
}

function RoleIcon({ role }: { role: string | null }) {
  const Icon = role === "teacher" ? GraduationCapIcon : UserIcon;
  return <Icon className="size-4 shrink-0 text-primary" />;
}

const CHIPS = {
  new: [BellIcon, "bg-info-tint text-info"],
  in_progress: [LoaderCircleIcon, "bg-info-tint text-info"],
  resolved: [CircleCheckIcon, "bg-success-tint text-success"],
  dismissed: [CircleXIcon, "bg-surface-muted text-ink-muted"],
} as const;
function Chip({ status }: { status: State }) {
  const { t } = useText();
  const [Icon, look] = CHIPS[status];
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold whitespace-nowrap " +
        look
      }
    >
      <Icon className="size-3.5" />
      {t[status]}
    </span>
  );
}

function Kpis({ metrics, loading }: { metrics?: ReportsPage["metrics"]; loading: boolean }) {
  const { t, n, locale } = useText();
  const current = metrics?.current;
  const before = metrics?.before;
  /** A number beside the same number a week ago. */
  function trend(now: number | null | undefined, then: number | null | undefined): ReactNode {
    if (typeof now !== "number" || typeof then !== "number") return t.noEvidence;
    if (now === then) return dash + " " + t.noChange;
    const up = now > then;
    const change =
      then === 0
        ? ""
        : new Intl.NumberFormat(locale, { style: "percent" }).format(Math.abs(now - then) / then);
    return (
      <>
        <ChevronDownIcon className={"inline size-3 " + (up ? "rotate-180" : "")} />{" "}
        {[up ? t.up : t.down, change, t.week].filter(Boolean).join(" ")}
      </>
    );
  }
  const cards = [
    [t.every, InboxIcon, current && n(current.total), trend(current?.total, before?.total)],
    [t.new, BellIcon, current && n(current.new), trend(current?.new, before?.new)],
    [
      t.in_progress,
      LoaderCircleIcon,
      current && n(current.inProgress),
      trend(current?.inProgress, before?.inProgress),
    ],
    [
      t.resolved,
      CheckIcon,
      current && n(current.resolved),
      trend(current?.resolved, before?.resolved),
    ],
    [
      t.median,
      ClockIcon,
      typeof current?.medianMs === "number" ? duration(current.medianMs, locale) : undefined,
      trend(current?.medianMs, before?.medianMs),
    ],
  ] as const;
  return (
    <div
      className="grid grid-cols-2 gap-4 lg:grid-cols-5 max-lg:[&>:first-child]:col-span-2"
      aria-busy={loading}
    >
      {cards.map(([label, Icon, value, change]) => (
        <section
          key={label}
          className="flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-5"
        >
          <div className="flex items-center justify-between gap-1">
            <h2 className="text-sm font-medium text-ink-muted">{label}</h2>
            <span className="rounded-control bg-secondary p-2 text-primary">
              <Icon className="size-5" />
            </span>
          </div>
          {loading ? (
            <Skeleton className="h-16 w-full" />
          ) : (
            <>
              <strong className="text-3xl">{value ?? dash}</strong>
              <p className="text-xs text-ink-muted">{change}</p>
            </>
          )}
        </section>
      ))}
    </div>
  );
}

function Report({
  id,
  token,
  done,
}: {
  id: string;
  token: string;
  done: (result: Closed) => void;
}) {
  const { t, admin, reasons, n, name, type, time } = useText();
  const { pathname } = useLocation();
  const { data, reload } = useFlagsData<Detail>(path + "/" + id, token);
  const [busy, send] = useState(false);
  const [notice, notify] = useState<{ ok: boolean; text: string }>();
  const [owner, choose] = useState<string>();
  const [note, write] = useState("");
  const [dismissing, dismiss] = useState(false);
  const report = data?.report;
  const title = report && [report.reference, type(report)].filter(Boolean).join(dot);
  const header = (
    <>
      <PageTitle title={report?.reference ?? admin.pages.reported} />
      <nav aria-label={t.trail} className="text-sm text-ink-muted">
        <Link to={pathname} className={link}>
          {admin.pages.reported}
        </Link>
        {report && (
          <>
            {crumb}
            <bdi>{report.reference ?? report.subject}</bdi>
          </>
        )}
      </nav>
    </>
  );
  if (!report)
    return (
      <>
        {header}
        {data === null ? (
          <AlertBanner tone="danger">
            {t.error}
            <button className={"ms-3 " + link} onClick={reload}>
              {admin.audit.retry}
            </button>
          </AlertBanner>
        ) : (
          <Skeleton className="h-96" />
        )}
      </>
    );

  async function act(action: "assign" | "resolve" | "dismiss", body: object = {}) {
    if (busy || !report) return;
    send(true);
    notify(undefined);
    const result = await apiRequest<{ report: { status: State }; notified?: boolean }>(
      path + "/" + id + "/" + action,
      { token, method: "POST", body: { version: report.version, ...body } },
    );
    send(false);
    dismiss(false);
    if (!result.ok) {
      const { kind, code } = result.error;
      notify({
        ok: false,
        text:
          code === "stale"
            ? t.stale
            : kind === "conflict"
              ? t.ownerGone
              : kind === "invalid"
                ? admin.customers.invalid
                : t.failed,
      });
      reload();
      return;
    }
    if (action !== "assign") {
      done({
        reference: report.reference,
        status: result.data.report.status,
        notified: result.data.notified === true,
      });
      return;
    }
    choose(undefined);
    notify({ ok: true, text: t.assignedNow });
    changed();
    reload();
  }
  const open = report.status === "new" || report.status === "in_progress";
  const owned = report.assignedTo?.id ?? "";
  const selected = owner ?? owned;
  return (
    <>
      {header}
      <header className="space-y-2">
        <h1 className="text-3xl font-bold [overflow-wrap:anywhere]">
          <bdi>{title}</bdi>
        </h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
          <Chip status={report.status} />
          {time(report.createdAt)}
        </p>
      </header>
      {notice && <AlertBanner tone={notice.ok ? "success" : "danger"}>{notice.text}</AlertBanner>}
      <div className="grid items-start gap-5 text-sm lg:grid-cols-[minmax(0,2.3fr)_minmax(260px,1fr)]">
        <div className="min-w-0 space-y-5">
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.what}</h2>
            <div className="flex flex-wrap items-center gap-4">
              <span className="grid h-20 w-28 place-items-center rounded-control bg-surface-muted text-primary">
                <TriangleAlertIcon className="size-7" />
              </span>
              <div className="min-w-0 flex-1 basis-48">
                <strong className="block text-base">
                  <bdi>{report.subject ?? t.removed}</bdi>
                </strong>
                <span className="text-ink-muted">
                  <bdi>{type(report)}</bdi>
                </span>
              </div>
            </div>
          </section>
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.reporter}</h2>
            <Reporter report={report} />
            {report.reason && <p className="font-bold">{reasons[report.reason]}</p>}
            {(report.description || report.manageable) && (
              <p className="whitespace-pre-wrap" dir="auto">
                {report.description ?? t.removed}
              </p>
            )}
          </section>
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.activity}</h2>
            <ul className="space-y-4">
              {report.activity.map((item, i) => (
                <li key={i} className="flex items-center gap-3">
                  <Avatar name={item.by ?? t.system} size="top" letters={2} />
                  <div>
                    <strong className="block">
                      {t.events[item.kind]} {item.to && <bdi>{item.to}</bdi>}
                    </strong>
                    <span className="text-ink-muted">
                      {item.by && (
                        <>
                          <bdi>{item.by}</bdi>
                          {dot}
                        </>
                      )}
                      {time(item.at)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
        {open && !report.manageable ? (
          <section className={panel}>
            <h2 className="text-lg font-bold">{admin.customers.reviewer}</h2>
            <p className="text-ink-muted">{t.readOnly}</p>
          </section>
        ) : open ? (
          <section className={panel}>
            <h2 className="text-lg font-bold">{t.actions}</h2>
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                void act("assign", { owner: selected });
              }}
            >
              <label className="font-bold">
                {t.assignTo}
                <select
                  className={field}
                  value={selected}
                  onChange={(e) => choose(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    {admin.flags.unassigned}
                  </option>
                  {report.assignedTo && !data.owners.some((o) => o.id === owned) && (
                    <option value={owned} disabled>
                      {name(report.assignedTo) + " " + admin.customers.unavailable}
                    </option>
                  )}
                  {data.owners.map((person) => (
                    <option key={person.id} value={person.id}>
                      {name(person)}
                    </option>
                  ))}
                </select>
              </label>
              <Button
                type="submit"
                variant="secondary"
                disabled={busy || !selected || selected === owned}
              >
                <UserIcon className="size-5" />
                {t.assign}
              </Button>
            </form>
            <Button variant="ghost" fullWidth disabled={busy} onClick={() => dismiss(true)}>
              <CloseIcon className="size-4" />
              {t.dismiss}
            </Button>
            <form
              className="grid gap-3 border-t border-line pt-4"
              onSubmit={(e) => {
                e.preventDefault();
                void act("resolve", { note: note.trim() });
              }}
            >
              <label className="font-bold">
                {admin.flags.resolution}
                <textarea
                  className={field}
                  rows={2}
                  maxLength={NOTE_MAX}
                  value={note}
                  aria-describedby="note-help"
                  onChange={(e) => write(e.target.value)}
                />
              </label>
              <Button type="submit" disabled={busy || !note.trim()}>
                <CheckIcon className="size-5" />
                {t.resolve}
              </Button>
              <p id="note-help" className="flex items-center gap-1 text-xs text-ink-muted">
                <LockIcon className="size-4 shrink-0" />
                {note.trim() ? t.private + " " + n(note.length) + " / " + n(NOTE_MAX) : t.needNote}
              </p>
            </form>
          </section>
        ) : (
          <section className={panel}>
            <h2 className="text-lg font-bold">{t[report.status]}</h2>
            <p className="text-ink-muted">
              {t.assigned}
              {dot}
              <bdi>{report.manageable ? name(report.assignedTo) : admin.customers.reviewer}</bdi>
            </p>
            {report.note && (
              <>
                <h3 className="font-bold">{admin.flags.resolution}</h3>
                <p className="whitespace-pre-wrap" dir="auto">
                  {report.note}
                </p>
              </>
            )}
          </section>
        )}
      </div>
      {dismissing && (
        <Dialog
          open
          title={t.dismissAsk}
          closeLabel={admin.customers.cancel}
          onClose={() => dismiss(false)}
          actions={
            <>
              <Button variant="ghost" onClick={() => dismiss(false)}>
                {admin.customers.cancel}
              </Button>
              <Button disabled={busy} onClick={() => void act("dismiss")}>
                {t.dismiss}
              </Button>
            </>
          }
        >
          {t.dismissHelp}
        </Dialog>
      )}
    </>
  );
}
