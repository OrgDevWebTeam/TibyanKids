import {
  AlertBanner,
  Button,
  Dialog,
  EmptyState,
  SelectField,
  Skeleton,
  StatusBadge,
} from "@tibyan/ui";
import { type ReactNode, useEffect, useRef, useState } from "react";
import {
  type LoaderFunctionArgs,
  useLoaderData,
  useLocation,
  useNavigate,
  useNavigation,
  useRevalidator,
} from "react-router";
import { PageTitle } from "@/components/page-title";
import {
  AUDIT_ACTIONS,
  AUDIT_RANGES,
  type AuditAction,
  type AuditEvent,
  type AuditFilters,
  type AuditKind,
  type AuditPage,
  type AuditRange,
  type AuditResult,
  MAX_EXPORT_ROWS,
  auditKind,
  exportAuditEvents,
  listAuditEvents,
  rangeFilter,
} from "@/features/admin/admin-api";
import { pageList, pageRange, shortId } from "@/features/admin/audit-format";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  CloseIcon,
  DownloadIcon,
  EyeIcon,
  InboxIcon,
  KeyIcon,
  ListChecksIcon,
  LockIcon,
  RocketIcon,
  SearchIcon,
  UserIcon,
  UsersIcon,
} from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { TEACHER_CARD, TeacherPageHeader } from "@/features/dashboard/teacher-frame";
import { fill } from "@/features/sessions/session-format";
import { formatDate, formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

// The audit log (Figma "Platform Admin", section 10, FE-14, FR-ADM-002): Default, Event detail,
// Export confirmation, Large result set, Empty, Loading, Error and No permission. Read-only,
// newest first. The filters live in the address so Back returns to them. The API filters by date,
// event type and result; the design's search, actor and role filters, the actors' names, a JSON
// export and a reason for the export have no API yet, so they are drawn but cannot be used.

const SIZES = [20, 50, 100] as const;
type Size = (typeof SIZES)[number];

type Params = {
  range: AuditRange;
  action?: AuditAction;
  result?: AuditResult;
  page: number;
  size: Size;
};

type Data = { params: Params; events: ApiResult<AuditPage> };

const RESULTS: AuditResult[] = ["success", "denied", "failure"];

function readParams(url: URL): Params {
  const get = (key: string) => url.searchParams.get(key) ?? "";
  const range = AUDIT_RANGES.find((value) => value === get("range")) ?? "7";
  const action = AUDIT_ACTIONS.find((value) => value === get("type"));
  const result = RESULTS.find((value) => value === get("result"));
  const page = Math.max(1, Math.floor(Number(get("page")) || 1));
  const size = SIZES.find((value) => String(value) === get("size")) ?? 20;
  return { range, page, size, ...(action ? { action } : {}), ...(result ? { result } : {}) };
}

function filtersOf(params: Params): AuditFilters {
  return {
    ...rangeFilter(params.range, new Date()),
    ...(params.action ? { action: params.action } : {}),
    ...(params.result ? { result: params.result } : {}),
  };
}

export async function loader({ request }: LoaderFunctionArgs): Promise<Data> {
  const session = getSession();
  if (session.status !== "signed-in") throw new Response("", { status: 401 });
  const params = readParams(new URL(request.url));
  const events = await listAuditEvents(session.token, filtersOf(params), params.page, params.size);
  return { params, events };
}

export function Component() {
  const { params, events } = useLoaderData<Data>();
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const navigate = useNavigate();
  const { pathname, state } = useLocation();
  const navigation = useNavigation();
  // A new filter or page reads the log again: the table shows its loading rows meanwhile.
  const loading = navigation.state === "loading" && navigation.location.pathname === pathname;
  const [shown, setShown] = useState<AuditEvent | null>(null);
  const ref = state?.auditId;
  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in" || typeof ref !== "string" || !/^[a-f0-9]{24}$/i.test(ref))
      return;
    let live = true;
    void listAuditEvents(session.token, { q: ref }, 1, 1).then((result) => {
      if (live && result.ok && result.data.items[0]?._id === ref) setShown(result.data.items[0]);
    });
    return () => {
      live = false;
    };
  }, [ref]);
  const [exporting, setExporting] = useState(false);

  function open(next: Partial<Params>) {
    const merged = { ...params, page: 1, ...next };
    const search = new URLSearchParams();
    if (merged.range !== "7") search.set("range", merged.range);
    if (merged.action) search.set("type", merged.action);
    if (merged.result) search.set("result", merged.result);
    if (merged.page > 1) search.set("page", String(merged.page));
    if (merged.size !== 20) search.set("size", String(merged.size));
    const text = search.toString();
    void navigate(text ? `?${text}` : pathname, { preventScrollReset: true });
  }

  const total = events.ok ? events.data.total : 0;
  const forbidden = !events.ok && events.error.kind === "forbidden";
  const filtered = params.range !== "7" || params.action || params.result;

  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader
        title={t.title}
        subtitle={fill(t.subtitle, {
          events: events.ok ? plural(locale, total, t.events) : "",
          range: t.rangeLower[params.range],
        }).replace(/^ · /, "")}
      >
        <Button
          variant="secondary"
          disabled={forbidden || !events.ok || total === 0}
          onClick={() => setExporting(true)}
        >
          <DownloadIcon className="size-5 shrink-0" />
          {t.export}
        </Button>
      </TeacherPageHeader>

      <p className="flex items-center gap-2 rounded-control bg-info-tint px-4 py-3 text-sm leading-[22px] font-bold text-info">
        <LockIcon className="size-4 shrink-0" />
        {t.appendOnly}
      </p>

      {forbidden ? (
        <NoPermission />
      ) : (
        <>
          <Filters params={params} onChange={open} />
          {!events.ok ? (
            <LoadError />
          ) : !loading && total === 0 ? (
            <section className={`${TEACHER_CARD} min-h-[320px] items-center justify-center`}>
              <EmptyState
                icon={<InboxIcon />}
                title={t.emptyTitle}
                description={t.emptyBody}
                action={
                  filtered ? (
                    <Button
                      onClick={() => open({ range: "7", action: undefined, result: undefined })}
                    >
                      {t.clear}
                    </Button>
                  ) : undefined
                }
              />
            </section>
          ) : (
            <>
              {total > MAX_EXPORT_ROWS && (
                <AlertBanner tone="info" title={t.largeTitle}>
                  {fill(t.largeBody, {
                    count: formatNumber(locale, total),
                    max: formatNumber(locale, MAX_EXPORT_ROWS),
                  })}
                </AlertBanner>
              )}
              <EventTable
                events={loading ? null : events.data}
                params={params}
                onOpen={setShown}
                onPage={(page) => open({ page })}
                onSize={(size) => open({ size })}
              />
            </>
          )}
        </>
      )}

      {shown && <EventDetail event={shown} onClose={() => setShown(null)} />}
      {exporting && events.ok && (
        <ExportDialog
          total={total}
          params={params}
          filters={filtersOf(params)}
          onClose={() => setExporting(false)}
        />
      )}
    </>
  );
}

/** Search and the five filters. Search, Actor and Role wait for their API. */
function Filters({
  params,
  onChange,
}: {
  params: Params;
  onChange: (next: Partial<Params>) => void;
}) {
  const { dict } = useI18n();
  const t = dict.admin.audit;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="audit-search" className="leading-6 font-bold text-ink">
          {t.search}
        </label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-ink-muted" />
          <input
            id="audit-search"
            type="search"
            disabled
            placeholder={t.searchHint}
            className="min-h-control w-full rounded-control border-2 border-control bg-surface ps-12 pe-4 text-body leading-6 font-medium text-ink placeholder:text-ink-muted disabled:bg-surface-muted"
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <SelectField
          id="audit-range"
          label={t.dateRange}
          value={params.range}
          onChange={(event) => onChange({ range: event.target.value as AuditRange })}
          options={AUDIT_RANGES.map((value) => ({ value, label: t.ranges[value] }))}
        />
        <SelectField
          id="audit-type"
          label={t.eventType}
          value={params.action ?? ""}
          onChange={(event) =>
            onChange({ action: (event.target.value || undefined) as AuditAction | undefined })
          }
          options={[
            { value: "", label: t.allTypes },
            ...AUDIT_ACTIONS.map((value) => ({ value, label: t.actions[value] })),
          ]}
        />
        <SelectField
          id="audit-actor"
          label={t.actor}
          disabled
          options={[{ value: "", label: t.anyone }]}
        />
        <SelectField
          id="audit-role"
          label={t.role}
          disabled
          options={[{ value: "", label: t.allRoles }]}
        />
        <SelectField
          id="audit-result"
          label={t.result}
          value={params.result ?? ""}
          onChange={(event) =>
            onChange({ result: (event.target.value || undefined) as AuditResult | undefined })
          }
          options={[
            { value: "", label: t.anyResult },
            ...RESULTS.map((value) => ({ value, label: t.results[value] })),
          ]}
        />
      </div>
    </div>
  );
}

const KIND_STYLE: Record<
  AuditKind,
  { style: string; Icon: (props: { className?: string }) => ReactNode }
> = {
  role: { style: "bg-secondary text-on-secondary", Icon: KeyIcon },
  account: { style: "bg-secondary text-on-secondary", Icon: UserIcon },
  childData: { style: "bg-warning-tint text-warning", Icon: EyeIcon },
  consent: { style: "bg-info-tint text-info", Icon: ListChecksIcon },
  content: { style: "bg-secondary text-on-secondary", Icon: RocketIcon },
  staff: { style: "bg-surface-muted text-ink-muted", Icon: UsersIcon },
  access: { style: "bg-danger-tint text-danger", Icon: LockIcon },
};

/** The event type's chip: its own icon and colour per kind, and the event's name. */
function EventChip({ action }: { action: string }) {
  const { dict } = useI18n();
  const { style, Icon } = KIND_STYLE[auditKind(action)];
  const label = (dict.admin.audit.actions as Record<string, string>)[action] ?? action;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-2 py-1 text-sm leading-5 font-medium ${style}`}
    >
      <Icon className="size-4 shrink-0" />
      {label}
    </span>
  );
}

const RESULT_TONE = { success: "success", denied: "danger", failure: "warning" } as const;

function ResultBadge({ result }: { result: AuditResult }) {
  const { dict } = useI18n();
  return <StatusBadge tone={RESULT_TONE[result]}>{dict.admin.audit.results[result]}</StatusBadge>;
}

/** "06 Dec 2026" ("6 ديسمبر 2026") and "11:42:08", in the admin's own time zone. */
function when(locale: "ar" | "en", at: string) {
  const date = new Date(at);
  const minutes = -date.getTimezoneOffset();
  const hours = `${Math.trunc(Math.abs(minutes) / 60)}${minutes % 60 ? `:${String(Math.abs(minutes) % 60).padStart(2, "0")}` : ""}`;
  return {
    // The design writes the day first in English too (British order), and without a leading
    // zero in Arabic.
    day:
      locale === "en"
        ? new Intl.DateTimeFormat("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }).format(date)
        : formatDate(locale, date, { day: "numeric", month: "long", year: "numeric" }),
    /** "UTC+3", as the event detail shows it. */
    zone: `UTC${minutes < 0 ? "−" : "+"}${hours}`,
    time: formatDate(locale, date, {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
  };
}

function useLabels() {
  const { dict } = useI18n();
  const t = dict.admin.audit;
  const role = (value?: string) =>
    value ? ((t.roles as Record<string, string>)[value] ?? value) : t.system;
  // The table shows a short id; the details sheet shows all of it.
  const target = (event: AuditEvent, full = false) =>
    event.targetType
      ? `${(t.targets as Record<string, string>)[event.targetType] ?? event.targetType}${
          event.targetId ? ` · ${full ? event.targetId : shortId(event.targetId)}` : ""
        }`
      : "—";
  return { role, target };
}

const CELL = "px-4 py-3 align-middle";

/** The table: one row per event, the page's range and the pagination under it. */
function EventTable({
  events,
  params,
  onOpen,
  onPage,
  onSize,
}: {
  /** Null while a new page loads: the design's loading rows. */
  events: AuditPage | null;
  params: Params;
  onOpen: (event: AuditEvent) => void;
  onPage: (page: number) => void;
  onSize: (size: Size) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const labels = useLabels();
  const columns = [
    t.columns.when,
    t.columns.actor,
    t.columns.role,
    t.columns.type,
    t.columns.target,
    t.columns.result,
  ];

  return (
    <section className={`${TEACHER_CARD} gap-0 overflow-hidden p-0 lg:p-0`}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[880px] border-collapse text-start">
          <thead className="bg-surface-muted">
            <tr>
              {columns.map((column) => (
                <th
                  key={column}
                  scope="col"
                  className="px-4 py-3 text-start text-sm leading-5 font-bold text-ink-muted"
                >
                  {column}
                </th>
              ))}
              <th scope="col" className="w-16 px-4 py-3">
                <span className="sr-only">{t.view}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {events === null
              ? Array.from({ length: 8 }, (_, index) => (
                  <tr key={index} className="border-t border-line">
                    {Array.from({ length: 7 }, (_, cell) => (
                      <td key={cell} className={CELL}>
                        <Skeleton className="h-4 w-full max-w-28" />
                      </td>
                    ))}
                  </tr>
                ))
              : events.items.map((event) => {
                  const at = when(locale, event.createdAt);
                  return (
                    <tr key={event._id} className="border-t border-line">
                      <td className={CELL}>
                        <span className="block text-sm leading-5 font-bold text-ink">{at.day}</span>
                        <span className="block text-sm leading-5 font-medium text-ink-muted">
                          {at.time}
                        </span>
                      </td>
                      <td className={`${CELL} text-sm leading-5 font-bold text-ink`}>
                        <bdi>{event.actorId ? shortId(event.actorId) : t.system}</bdi>
                      </td>
                      <td className={`${CELL} text-sm leading-5 font-medium text-ink`}>
                        {labels.role(event.actorRole)}
                      </td>
                      <td className={CELL}>
                        <EventChip action={event.action} />
                      </td>
                      <td className={`${CELL} text-sm leading-5 font-medium text-ink`}>
                        <bdi>{labels.target(event)}</bdi>
                      </td>
                      <td className={CELL}>
                        <ResultBadge result={event.result} />
                      </td>
                      <td className={`${CELL} text-end`}>
                        <button
                          type="button"
                          aria-label={t.view}
                          onClick={() => onOpen(event)}
                          className={`grid size-10 place-items-center rounded-control text-primary hover:bg-surface-muted ${FOCUS_RING}`}
                        >
                          <EyeIcon className="size-6" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
      </div>
      <Pager events={events} params={params} onPage={onPage} onSize={onSize} />
    </section>
  );
}

function Pager({
  events,
  params,
  onPage,
  onSize,
}: {
  events: AuditPage | null;
  params: Params;
  onPage: (page: number) => void;
  onSize: (size: Size) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const number = (value: number) => formatNumber(locale, value);
  const pages = events?.pages ?? 0;
  const range = events ? pageRange(params.page, params.size, events.total) : null;
  const arrow = `grid size-10 place-items-center rounded-full text-ink hover:bg-surface-muted disabled:text-ink-disabled disabled:hover:bg-transparent ${FOCUS_RING}`;

  return (
    <div className="flex flex-wrap items-center gap-4 border-t border-line px-4 py-3">
      <p className="text-sm leading-5 font-medium text-ink-muted" aria-live="polite">
        {range && events
          ? fill(t.showing, {
              from: number(range.from),
              to: number(range.to),
              total: number(events.total),
            })
          : t.loading}
      </p>
      {events && events.total > params.size && (
        <select
          aria-label={t.perPageLabel}
          value={params.size}
          onChange={(event) => onSize(Number(event.target.value) as Size)}
          className={`h-10 rounded-full border border-line bg-surface px-4 text-sm leading-5 font-bold text-ink ${FOCUS_RING}`}
        >
          {SIZES.map((size) => (
            <option key={size} value={size}>
              {fill(t.perPage, { size: number(size) })}
            </option>
          ))}
        </select>
      )}
      <span className="flex-1" />
      {pages > 1 && (
        <nav aria-label={t.pagesLabel}>
          <ul className="flex items-center gap-1">
            <li>
              <button
                type="button"
                aria-label={t.previous}
                disabled={params.page <= 1}
                onClick={() => onPage(params.page - 1)}
                className={arrow}
              >
                <ChevronBackIcon />
              </button>
            </li>
            {pageList(params.page, pages).map((page, index) =>
              page === "gap" ? (
                <li key={`gap-${index}`} aria-hidden="true" className="px-1 text-ink-muted">
                  {t.gap}
                </li>
              ) : (
                <li key={page}>
                  <button
                    type="button"
                    aria-label={fill(t.page, { page: number(page) })}
                    aria-current={page === params.page ? "page" : undefined}
                    onClick={() => onPage(page)}
                    className={`grid h-10 min-w-10 place-items-center rounded-full px-2 text-sm leading-5 font-bold ${
                      page === params.page
                        ? "bg-secondary text-on-secondary"
                        : "text-ink hover:bg-surface-muted"
                    } ${FOCUS_RING}`}
                  >
                    {number(page)}
                  </button>
                </li>
              ),
            )}
            <li>
              <button
                type="button"
                aria-label={t.next}
                disabled={params.page >= pages}
                onClick={() => onPage(params.page + 1)}
                className={arrow}
              >
                <ChevronForwardIcon />
              </button>
            </li>
          </ul>
        </nav>
      )}
    </div>
  );
}

/** Error: the log did not load. Events keep being recorded; the admin can try again. */
function LoadError() {
  const { dict } = useI18n();
  const t = dict.admin.audit;
  const revalidator = useRevalidator();
  return (
    <AlertBanner
      tone="danger"
      title={t.errorTitle}
      action={
        <Button
          variant="ghost"
          loading={revalidator.state === "loading"}
          onClick={() => void revalidator.revalidate()}
        >
          {t.retry}
        </Button>
      }
    >
      {t.errorBody}
    </AlertBanner>
  );
}

/** No permission: the API refused the log (only platform admins read it). */
function NoPermission() {
  const { dict } = useI18n();
  const t = dict.admin.audit;
  return (
    <section className={`${TEACHER_CARD} min-h-[320px] items-center justify-center`}>
      <EmptyState icon={<LockIcon />} title={t.deniedTitle} description={t.deniedBody} />
    </section>
  );
}

/**
 * Event detail: a sheet at the end of the page with what the API keeps for the event. The design
 * also shows the re-authentication, the device, the integrity seal, "Copy link" and "Export this
 * record": none of them has an API yet.
 */
function EventDetail({ event, onClose }: { event: AuditEvent; onClose: () => void }) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const d = t.detail;
  const labels = useLabels();
  const ref = useRef<HTMLDialogElement>(null);
  const at = when(locale, event.createdAt);
  const meta = event.meta ?? {};

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  // [label, value, shown in a tinted box like the design's "Change"]
  const rows: [string, ReactNode, boolean?][] = [
    [d.when, `${at.day}${locale === "ar" ? "،" : ","} ${at.time} (${at.zone})`],
    [
      d.actor,
      <bdi key="actor">
        {labels.role(event.actorRole)}
        {event.actorId ? ` · ${event.actorId}` : ""}
      </bdi>,
    ],
    [d.target, <bdi key="target">{labels.target(event, true)}</bdi>],
  ];
  if (meta.fromRole || meta.toRole) {
    rows.push([
      d.change,
      fill(d.roleChange, { from: labels.role(meta.fromRole), to: labels.role(meta.toRole) }),
      true,
    ]);
  }
  if (meta.reason) rows.push([d.reason, <bdi key="reason">{meta.reason}</bdi>]);
  if (meta.field) rows.push([d.field, <bdi key="field">{meta.field}</bdi>]);
  if (meta.requestId) rows.push([d.request, <bdi key="request">{meta.requestId}</bdi>]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="audit-event-title"
      onClose={onClose}
      className="my-0 ms-auto me-0 h-dvh max-h-none w-full max-w-[480px] border-0 bg-surface p-0 text-ink shadow-[0_24px_48px_-8px_color-mix(in_srgb,var(--tibyan-shadow)_18%,transparent)] backdrop:bg-[color-mix(in_srgb,var(--tibyan-overlay)_60%,transparent)]"
    >
      <div className="flex flex-col gap-6 p-6">
        <div className="flex items-start gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-3">
            <h2 id="audit-event-title" className="text-2xl leading-8 font-bold">
              <bdi>{event._id}</bdi>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <EventChip action={event.action} />
              <ResultBadge result={event.result} />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-muted px-2.5 py-0.5 text-caption font-medium text-ink-muted">
                <LockIcon className="size-3.5 shrink-0" />
                {d.readOnlyTag}
              </span>
            </div>
          </div>
          <button
            type="button"
            aria-label={d.close}
            onClick={() => ref.current?.close()}
            className={`grid size-10 shrink-0 place-items-center rounded-control text-ink-muted hover:bg-surface-muted ${FOCUS_RING}`}
          >
            <CloseIcon className="size-5" />
          </button>
        </div>
        <dl className="flex flex-col gap-4">
          {rows.map(([term, value, box]) => (
            <div
              key={term}
              className={`flex flex-col gap-1 ${box ? "rounded-control bg-secondary/60 p-4" : ""}`}
            >
              <dt className="text-sm leading-5 font-medium text-ink-muted">{term}</dt>
              <dd className="leading-6 font-bold break-all text-ink">{value}</dd>
            </div>
          ))}
        </dl>
        <p className="flex items-center gap-2 rounded-control bg-info-tint px-4 py-3 text-sm leading-[22px] font-medium text-info">
          <LockIcon className="size-4 shrink-0" />
          {d.readOnly}
        </p>
      </div>
    </dialog>
  );
}

/**
 * Export confirmation: how many events go into the file and its format, then the CSV download.
 * The API exports at most 5,000 events, newest first, and records the export in the log.
 */
function ExportDialog({
  total,
  params,
  filters,
  onClose,
}: {
  total: number;
  params: Params;
  filters: AuditFilters;
  onClose: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const e = t.exportDialog;
  const [working, setWorking] = useState(false);
  const [failed, setFailed] = useState(false);
  const revalidator = useRevalidator();
  const count = formatNumber(locale, Math.min(total, MAX_EXPORT_ROWS));

  async function download() {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setWorking(true);
    setFailed(false);
    const result = await exportAuditEvents(session.token, filters);
    setWorking(false);
    if (!result.ok) {
      setFailed(true);
      return;
    }
    const url = URL.createObjectURL(result.data.blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = result.data.fileName;
    link.click();
    // Some browsers cancel the download when its address goes away in the same moment.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onClose();
    // The export is itself an audit event: read the log again so it shows.
    void revalidator.revalidate();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={fill(e.title, { count })}
      closeLabel={t.detail.close}
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            {e.cancel}
          </Button>
          <Button loading={working} onClick={() => void download()}>
            <DownloadIcon className="size-5 shrink-0" />
            {fill(e.confirm, { count })}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-[22px] font-medium text-ink-muted">
        {[t.ranges[params.range], params.action ? t.actions[params.action] : t.allTypes].join(
          " · ",
        )}
      </p>
      <div className="flex flex-col gap-2">
        <span className="leading-6 font-bold text-ink">{e.format}</span>
        <span className="inline-flex w-fit rounded-full bg-secondary px-4 py-1.5 text-sm leading-5 font-bold text-on-secondary">
          {e.csv}
        </span>
      </div>
      {total > MAX_EXPORT_ROWS && (
        <AlertBanner tone="warning" title={e.cappedTitle}>
          {fill(e.cappedBody, {
            total: formatNumber(locale, total),
            max: formatNumber(locale, MAX_EXPORT_ROWS),
          })}
        </AlertBanner>
      )}
      <p className="text-sm leading-[22px] font-medium text-ink-muted">{e.logged}</p>
      {failed && <AlertBanner tone="danger">{e.failed}</AlertBanner>}
    </Dialog>
  );
}
