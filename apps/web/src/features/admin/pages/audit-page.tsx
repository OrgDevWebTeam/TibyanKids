import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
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
import { useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import {
  AUDIT_RANGES,
  type AuditEvent,
  type AuditFilters,
  type AuditPage,
  type AuditRange,
  type AuditResult,
  MAX_EXPORT_ROWS,
  exportAuditEvents,
  saveExport,
  listAuditEvents,
  listCharges,
  type Charge,
  type ChargePage,
  rangeFilter,
} from "@/features/admin/api/admin-api";
import {
  AUDIT_CATEGORIES,
  AUDIT_RISKS,
  type AuditAction,
  type AuditCategory,
  type AuditRisk,
  aboutAction,
  auditActions,
} from "@/features/admin/utils/audit-catalog";
import { planChange } from "@/features/admin/utils/audit-change";
import { AuditActor, AuditTarget } from "@/features/admin/components/audit-people";
import { pageList, pageRange, shortId } from "@/features/admin/utils/audit-format";
import {
  CalendarIcon,
  CircleHelpIcon,
  CreditCardIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
  CloseIcon,
  DownloadIcon,
  EyeIcon,
  InboxIcon,
  ListChecksIcon,
  LockIcon,
  RocketIcon,
  SearchIcon,
  SettingsIcon,
  UserIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { TEACHER_CARD, TeacherPageHeader } from "@/shared/components/teacher-frame";
import { fill } from "@/shared/utils/session-format";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession, useSession } from "@/shared/session/session-store";

const tabs = ["all", "content_admin", "reviewer", "teacher", "payments"] as const;
type Tab = (typeof tabs)[number];
const SIZES = [8, 20, 50, 100] as const;
type Size = (typeof SIZES)[number];

type Params = {
  range: AuditRange;
  tab: Tab;
  role?: string;
  kind?: string;
  state?: string;
  start?: string;
  end?: string;
  action?: AuditAction;
  category?: AuditCategory;
  risk?: AuditRisk;
  result?: AuditResult;
  page: number;
  size: Size;
};

type Data = { key: string; events: ApiResult<AuditPage | ChargePage>; filters: AuditFilters };

const RESULTS: AuditResult[] = ["success", "denied", "failure"];

function readParams(search: string): Params {
  const query = new URLSearchParams(search);
  const get = (key: string) => query.get(key) ?? "";
  const range = AUDIT_RANGES.find((value) => value === get("range")) ?? "7";
  const action = auditActions().find((value) => value === get("type"));
  const category = AUDIT_CATEGORIES.find((value) => value === get("category"));
  const risk = AUDIT_RISKS.find((value) => value === get("risk"));
  const result = RESULTS.find((value) => value === get("result"));
  const page = Math.max(1, Math.floor(Number(get("page")) || 1));
  const size = SIZES.find((value) => String(value) === get("size")) ?? 8;
  const tab = tabs.find((v) => v === get("tab")) ?? "all";
  return {
    range,
    page,
    size,
    tab,
    role: get("role") || undefined,
    kind: get("kind") || undefined,
    state: get("state") || undefined,
    start: get("start") || undefined,
    end: get("end") || undefined,
    ...(action ? { action } : {}),
    ...(category ? { category } : {}),
    ...(risk ? { risk } : {}),
    ...(result ? { result } : {}),
  };
}

export function Component() {
  const session = useSession();
  return (
    <AuditWorkspace
      key={session.status === "signed-in" ? session.account.userId : session.status}
    />
  );
}
function AuditWorkspace() {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const navigate = useNavigate();
  const { pathname, state, search } = useLocation();
  const params = readParams(search);
  const payment = params.tab === "payments";
  const [term, setTerm] = useState("");
  const q = term.trim();
  const [revision, reload] = useState(0);
  const [data, setData] = useState<Data>();
  const session = useSession();
  const token =
    session.status === "signed-in" &&
    !session.childLogin &&
    session.account.roles.includes("platform_admin")
      ? session.token
      : "";
  const custom =
    params.start !== undefined ||
    params.end !== undefined ||
    new URLSearchParams(search).has("custom");
  const from = new Date(params.start + "T00:00:00"),
    to = new Date(params.end + "T23:59:59.999");
  const problem =
    custom && !(from <= to)
      ? t.dateError
      : q && payment && !/^[a-f0-9]{24}$/i.test(q)
        ? t.invalid
        : q.length === 1
          ? t.min
          : "";
  const key = JSON.stringify([
    pathname,
    search,
    q,
    revision,
    session.status === "signed-in" ? session.account.userId : null,
  ]);
  useEffect(() => {
    if (problem || !token) return;
    let live = true;
    const timer = setTimeout(
      async () => {
        const p = readParams(search);
        const dates = custom
          ? {
              from: new Date(p.start + "T00:00:00").toISOString(),
              to: new Date(p.end + "T23:59:59.999").toISOString(),
            }
          : { ...rangeFilter(p.range, new Date()), to: new Date().toISOString() };
        const filters = {
          ...dates,
          q: q || undefined,
          action: p.action,
          category: p.category,
          risk: p.risk,
          result: p.result,
          role: p.tab === "all" ? p.role : p.tab,
        };
        const result = payment
          ? await listCharges(token, { ...dates, q, kind: p.kind, state: p.state }, p.page, p.size)
          : await listAuditEvents(token, filters, p.page, p.size);
        if (live) setData({ key, events: result, filters });
      },
      q ? 280 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [custom, key, payment, pathname, problem, q, search, token]);
  const events = data?.key === key ? data.events : undefined;
  const loading = !events;
  const [charge, selectCharge] = useState<Charge | null>(null);
  const [one, selectOne] = useState<string>();
  const refresh = () => reload((v) => v + 1);
  const [shown, setShown] = useState<AuditEvent | null>(null);
  const ref = state?.auditId;
  useEffect(() => {
    const session = getSession();
    if (
      !token ||
      session.status !== "signed-in" ||
      typeof ref !== "string" ||
      !/^[a-f0-9]{24}$/i.test(ref)
    )
      return;
    let live = true;
    void listAuditEvents(session.token, { eventId: ref }, 1, 1).then((result) => {
      if (live && result.ok && result.data.items[0]?._id === ref) setShown(result.data.items[0]);
    });
    return () => {
      live = false;
    };
  }, [ref, token]);
  const [limited, setLimited] = useState(false);
  const [exporting, setExporting] = useState(false);

  function open(next: Partial<Params>) {
    // From the address and not the last render: the router changes it first, so a filter chosen right
    // after another one would otherwise undo it
    const merged = { ...readParams(window.location.search), page: 1, ...next };
    const search = new URLSearchParams();
    if (merged.tab !== "all") search.set("tab", merged.tab);
    if (merged.role) search.set("role", merged.role);
    if (merged.kind) search.set("kind", merged.kind);
    if (merged.state) search.set("state", merged.state);
    if (merged.start !== undefined || merged.end !== undefined) {
      search.set("custom", "1");
      if (merged.start) search.set("start", merged.start);
      if (merged.end) search.set("end", merged.end);
    }
    if (merged.range !== "7") search.set("range", merged.range);
    if (merged.category) search.set("category", merged.category);
    if (merged.risk) search.set("risk", merged.risk);
    if (merged.action) search.set("type", merged.action);
    if (merged.result) search.set("result", merged.result);
    if (merged.page > 1) search.set("page", String(merged.page));
    if (merged.size !== 8) search.set("size", String(merged.size));
    const text = search.toString();
    void navigate(text ? `?${text}` : pathname, { preventScrollReset: true });
  }

  const total = events?.ok ? events.data.total : 0;
  const forbidden = !token || (events?.ok === false && events.error.kind === "forbidden");
  const filtered =
    custom ||
    q ||
    params.range !== "7" ||
    params.tab !== "all" ||
    params.role ||
    params.action ||
    params.category ||
    params.risk ||
    params.result;
  const rangeLabel = custom ? [params.start, params.end].join(" – ") : t.rangeLower[params.range];
  return (
    <>
      <PageTitle title={t.title} />
      <TeacherPageHeader
        title={t.title}
        subtitle={fill(t.subtitle, {
          events: events?.ok ? plural(locale, total, t.events) : "",
          range: forbidden ? "" : rangeLabel,
        }).replace(/^ · /, "")}
      >
        <Button
          variant="secondary"
          disabled={payment || forbidden || !events?.ok || total === 0}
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

      {limited && !forbidden && (
        <AlertBanner tone="warning">
          {fill(t.exportDialog.truncated, { max: formatNumber(locale, MAX_EXPORT_ROWS) })}
        </AlertBanner>
      )}
      {forbidden ? (
        <NoPermission />
      ) : (
        <>
          <nav className="flex flex-wrap gap-2">
            {tabs.map((tab) => (
              <button
                key={tab}
                aria-pressed={params.tab === tab}
                className={
                  "rounded-full border border-ink-muted px-4 py-3 text-sm font-bold aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-primary " +
                  FOCUS_RING
                }
                onClick={() => {
                  if (payment !== (tab === "payments")) setTerm("");
                  open({
                    tab,
                    role: undefined,
                    action: payment || tab === "payments" ? undefined : params.action,
                    category: payment || tab === "payments" ? undefined : params.category,
                    risk: payment || tab === "payments" ? undefined : params.risk,
                    result: payment || tab === "payments" ? undefined : params.result,
                    state: undefined,
                    kind: undefined,
                  });
                }}
              >
                {tab === "all" ? t.all : tab === "payments" ? t.payments : t.roles[tab]}
              </button>
            ))}
          </nav>
          <Filters
            params={params}
            onChange={open}
            term={term}
            setTerm={(v) => {
              setTerm(v);
              if (params.page !== 1) open({ page: 1 });
            }}
            custom={custom}
          />
          {payment && <p className="text-sm text-ink-muted">{t.paymentInfo}</p>}
          {problem ? (
            <p role="alert">{problem}</p>
          ) : events && !events.ok ? (
            <LoadError retry={refresh} />
          ) : !loading && total === 0 ? (
            <section className={`${TEACHER_CARD} min-h-[320px] items-center justify-center`}>
              <EmptyState
                icon={<InboxIcon />}
                title={t.emptyTitle}
                description={t.emptyBody}
                action={
                  filtered ? (
                    <Button
                      onClick={() => {
                        setTerm("");
                        void navigate(pathname);
                      }}
                    >
                      {t.clear}
                    </Button>
                  ) : undefined
                }
              />
            </section>
          ) : (
            <>
              {!payment && total > MAX_EXPORT_ROWS && (
                <AlertBanner tone="info" title={t.largeTitle}>
                  {fill(t.largeBody, {
                    count: formatNumber(locale, total),
                    max: formatNumber(locale, MAX_EXPORT_ROWS),
                  })}
                </AlertBanner>
              )}
              {payment ? (
                <Charges
                  events={events?.ok ? (events.data as ChargePage) : null}
                  params={params}
                  onOpen={selectCharge}
                  open={open}
                />
              ) : (
                <EventTable
                  events={events?.ok ? (events.data as AuditPage) : null}
                  params={params}
                  onOpen={setShown}
                  onPage={(page) => open({ page })}
                  onSize={(size) => open({ size })}
                />
              )}
            </>
          )}
        </>
      )}

      {charge && events?.ok && payment && (
        <ChargeDialog charge={charge} close={() => selectCharge(null)} />
      )}
      {shown && events?.ok && !payment && (
        <EventDetail
          single={() => {
            selectOne(shown._id);
            setShown(null);
            setExporting(true);
          }}
          event={shown}
          onClose={() => setShown(null)}
          search={(id) => {
            setShown(null);
            setTerm(id);
            void navigate("?range=all", { preventScrollReset: true });
          }}
        />
      )}
      {exporting && events?.ok && !payment && (
        <ExportDialog
          total={one ? 1 : total}
          rangeLabel={one ?? rangeLabel}
          refresh={(truncated) => {
            setLimited(truncated);
            refresh();
          }}
          filters={one ? { eventId: one } : data!.filters}
          onClose={() => {
            selectOne(undefined);
            setExporting(false);
          }}
        />
      )}
    </>
  );
}

function Filters({
  params,
  onChange,
  term,
  setTerm,
  custom,
}: {
  params: Params;
  onChange: (next: Partial<Params>) => void;
  term: string;
  setTerm: (v: string) => void;
  custom: boolean;
}) {
  const payment = params.tab === "payments";
  const { dict } = useI18n();
  const t = dict.admin.audit;
  // A chosen event type that is not in the new area or risk would find nothing
  const narrow = (next: Pick<Params, "category" | "risk">) => {
    const { action } = params;
    const kept = action && auditActions({ ...params, ...next }).includes(action);
    onChange({ ...next, action: kept ? action : undefined });
  };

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
            autoComplete="off"
            value={term}
            maxLength={100}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={payment ? t.charge : t.searchHint}
            className="min-h-control w-full rounded-control border-2 border-control bg-surface ps-12 pe-4 text-body leading-6 font-medium text-ink placeholder:text-ink-muted disabled:bg-surface-muted"
          />
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <SelectField
          id="audit-range"
          label={t.dateRange}
          value={custom ? "custom" : params.range}
          onChange={(e) =>
            onChange(
              e.target.value === "custom"
                ? { start: "", end: "" }
                : { range: e.target.value as AuditRange, start: undefined, end: undefined },
            )
          }
          options={[
            ...AUDIT_RANGES.map((value) => ({ value, label: t.ranges[value] })),
            { value: "custom", label: t.custom },
          ]}
        />
        {payment ? (
          <>
            <SelectField
              id="payment-kind"
              label={t.kind}
              value={params.kind ?? ""}
              onChange={(e) => onChange({ kind: e.target.value })}
              options={[
                { value: "", label: t.allTypes },
                ...Object.entries(t.kinds).map(([value, label]) => ({ value, label })),
              ]}
            />
            <SelectField
              id="payment-state"
              label={t.state}
              value={params.state ?? ""}
              onChange={(e) => onChange({ state: e.target.value })}
              options={[
                { value: "", label: t.anyResult },
                ...Object.entries(t.states).map(([value, label]) => ({ value, label })),
              ]}
            />
          </>
        ) : (
          <>
            <SelectField
              id="audit-risk"
              label={t.risk}
              value={params.risk ?? ""}
              onChange={(event) =>
                narrow({ risk: (event.target.value || undefined) as AuditRisk | undefined })
              }
              options={[
                { value: "", label: t.allRisks },
                ...AUDIT_RISKS.map((value) => ({ value, label: t.risks[value] })),
              ]}
            />
            <SelectField
              id="audit-category"
              label={t.category}
              value={params.category ?? ""}
              onChange={(event) =>
                narrow({ category: (event.target.value || undefined) as AuditCategory | undefined })
              }
              options={[
                { value: "", label: t.allCategories },
                ...AUDIT_CATEGORIES.map((value) => ({ value, label: t.categories[value] })),
              ]}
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
                ...auditActions(params).map((value) => ({ value, label: t.actions[value] })),
              ]}
            />
            {params.tab === "all" && (
              <SelectField
                id="audit-role"
                label={t.role}
                value={params.role ?? ""}
                onChange={(e) => onChange({ role: e.target.value })}
                options={[
                  { value: "", label: t.allRoles },
                  ...Object.entries(t.roles).map(([value, label]) => ({ value, label })),
                ]}
              />
            )}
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
          </>
        )}
      </div>
      {custom && (
        <div className="grid grid-cols-2 gap-4">
          {(["start", "end"] as const).map((k) => (
            <label key={k}>
              {k === "start" ? t.from : t.to}
              <input
                type="date"
                className="block w-full rounded-control border bg-surface p-3"
                value={params[k] ?? ""}
                onChange={(e) => onChange({ [k]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
const KIND_STYLE: Record<
  AuditCategory,
  { style: string; Icon: (props: { className?: string }) => ReactNode }
> = {
  security: { style: "bg-danger-tint text-danger", Icon: LockIcon },
  accounts: { style: "bg-secondary text-on-secondary", Icon: UserIcon },
  children: { style: "bg-warning-tint text-warning", Icon: EyeIcon },
  consent: { style: "bg-info-tint text-info", Icon: ListChecksIcon },
  sessions: { style: "bg-surface-muted text-ink-muted", Icon: CalendarIcon },
  content: { style: "bg-secondary text-on-secondary", Icon: RocketIcon },
  payments: { style: "bg-info-tint text-info", Icon: CreditCardIcon },
  support: { style: "bg-warning-tint text-warning", Icon: CircleHelpIcon },
  platform: { style: "bg-surface-muted text-ink-muted", Icon: SettingsIcon },
};

/** The event type's chip: its own icon and colour per kind, and the event's name. */
function EventChip({ action }: { action: string }) {
  const { dict } = useI18n();
  const { style, Icon } = KIND_STYLE[aboutAction(action)?.category ?? "platform"];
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

/** The coupon, and the plan before and after, under the event type. */
function PlanChange({ event }: { event: AuditEvent }) {
  const { dict, locale } = useI18n();
  const change = planChange(event, dict);
  if (!change) return null;
  const { about, from, to } = change;
  return (
    <span className="text-sm leading-5 font-medium [overflow-wrap:anywhere] text-ink">
      {about && <bdi className="block font-bold">{about}</bdi>}
      {from && (
        <>
          <bdi className="text-ink-muted">{from}</bdi> {locale === "ar" ? "←" : "→"}{" "}
        </>
      )}
      <bdi>{to}</bdi>
    </span>
  );
}

const RISK_TONE = { high: "danger", medium: "warning", low: "neutral" } as const;

function RiskBadge({ action }: { action: string }) {
  const { dict } = useI18n();
  const risk = aboutAction(action)?.risk;
  return risk ? (
    <StatusBadge tone={RISK_TONE[risk]}>{dict.admin.audit.risks[risk]}</StatusBadge>
  ) : null;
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

function useRoleName() {
  const { roles, unknown } = useI18n().dict.admin.audit;
  return (value?: string) =>
    value ? ((roles as Record<string, string>)[value] ?? value) : unknown;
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
  const columns = [
    t.columns.when,
    t.columns.actor,
    t.columns.type,
    t.columns.target,
    t.columns.result,
  ];

  return (
    <section
      aria-busy={events === null}
      className={`${TEACHER_CARD} gap-0 overflow-hidden p-0 lg:p-0`}
    >
      <ResizableTable
        name="audit"
        className="w-full min-w-[860px] border-collapse text-start max-lg:[&_td]:px-2 max-lg:[&_th]:px-2"
      >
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
                  {Array.from({ length: 6 }, (_, cell) => (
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
                    <td className={CELL}>
                      <AuditActor event={event} />
                    </td>
                    <td className={CELL}>
                      <div className="flex flex-col items-start gap-1.5">
                        <EventChip action={event.action} />
                        <PlanChange event={event} />
                        {/* Low is the everyday use: a badge on every row would hide the others */}
                        {aboutAction(event.action)?.risk !== "low" && (
                          <RiskBadge action={event.action} />
                        )}
                      </div>
                    </td>
                    <td className={CELL}>
                      <AuditTarget event={event} />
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
      </ResizableTable>
      <Pager events={events} params={params} onPage={onPage} onSize={onSize} />
    </section>
  );
}

function useCharge() {
  const { dict, locale } = useI18n(),
    t = dict.admin.audit;
  const columns = [t.columns.when, t.paidBy, t.plan, t.kind, t.amount, t.state];
  function money(cents: number, currency: string) {
    return Number.isSafeInteger(cents) && /^[A-Z]{3}$/.test(currency)
      ? (cents / 100).toLocaleString(locale, {
          style: "currency",
          currency,
          currencyDisplay: "code",
          minimumFractionDigits: 2,
        })
      : t.unknown;
  }
  function values(row: Charge) {
    const at = when(locale, row.createdAt);
    return [
      at.day + " " + at.time,
      t.unknown,
      row.plan?.name?.[locale] || row.plan?.key || t.unknown,
      t.kinds[row.kind as keyof typeof t.kinds] ?? t.unknown,
      money(row.amountCents, row.currency),
      t.states[row.status as keyof typeof t.states] ?? t.unknown,
    ];
  }
  return { t, columns, values, money };
}
function Charges({
  events,
  params,
  onOpen,
  open,
}: {
  events: ChargePage | null;
  params: Params;
  onOpen: (charge: Charge) => void;
  open: (next: Partial<Params>) => void;
}) {
  const { t, columns, values } = useCharge();
  return (
    <section className={TEACHER_CARD + " min-w-0 overflow-hidden p-0 lg:p-0"}>
      <ResizableTable
        name="charges"
        className="w-full min-w-[760px] text-sm [&_td]:p-3 [&_th]:p-3 [&_th]:text-start"
      >
        <thead className="bg-surface-muted">
          <tr>
            {columns.map((label) => (
              <th key={label}>{label}</th>
            ))}
            <th aria-label={t.detail.readOnlyTag} />
          </tr>
        </thead>
        <tbody>
          {events ? (
            events.items.map((row) => (
              <tr key={row._id}>
                {values(row).map((v, i) => (
                  <td key={columns[i]}>
                    {i === 5 ? (
                      <StatusBadge
                        tone={
                          row.status === "paid"
                            ? "success"
                            : row.status === "failed"
                              ? "danger"
                              : row.status === "pending"
                                ? "warning"
                                : "info"
                        }
                      >
                        {v}
                      </StatusBadge>
                    ) : (
                      v
                    )}
                  </td>
                ))}
                <td>
                  <button
                    aria-label={t.charge + " " + shortId(row._id)}
                    className={FOCUS_RING + " p-2 text-primary"}
                    onClick={() => onOpen(row)}
                  >
                    <EyeIcon className="size-5" />
                  </button>
                </td>
              </tr>
            ))
          ) : (
            <tr>
              <td colSpan={7}>
                <Skeleton className="h-52" />
              </td>
            </tr>
          )}
        </tbody>
      </ResizableTable>
      <Pager
        events={events}
        params={params}
        onPage={(page) => open({ page })}
        onSize={(size) => open({ size })}
      />
    </section>
  );
}
function ChargeDialog({ charge, close }: { charge: Charge; close: () => void }) {
  const { columns, values, t, money } = useCharge();
  return (
    <Dialog open title={t.payments} closeLabel={t.detail.close} onClose={close}>
      <dl className="grid grid-cols-2 gap-3">
        <dt>{t.charge}</dt>
        <dd className="break-all">{charge._id}</dd>
        {values(charge).map((v, i) => (
          <div className="contents" key={columns[i]}>
            <dt>{columns[i]}</dt>
            <dd>{v}</dd>
          </div>
        ))}
        {charge.refundedCents !== undefined && (
          <>
            <dt>{t.refunded}</dt>
            <dd>{money(charge.refundedCents, charge.currency)}</dd>
          </>
        )}
      </dl>
    </Dialog>
  );
}
function Pager({
  events,
  params,
  onPage,
  onSize,
}: {
  events: Pick<AuditPage, "pages" | "total"> | null;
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

function LoadError({ retry }: { retry: () => void }) {
  const { dict } = useI18n();
  const t = dict.admin.audit;

  return (
    <AlertBanner
      tone="danger"
      title={t.errorTitle}
      action={
        <Button variant="ghost" onClick={retry}>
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

function EventDetail({
  event,
  onClose,
  single,
  search,
}: {
  event: AuditEvent;
  onClose: () => void;
  single: () => void;
  /** Shows everything the log has with this id. */
  search: (id: string) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const d = t.detail;
  const roleName = useRoleName();
  const about = aboutAction(event.action);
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
    [d.actor, <AuditActor key="actor" event={event} />],
    [d.target, <AuditTarget key="target" event={event} />],
  ];
  if (about) rows.push([d.category, t.categories[about.category]]);
  if (meta.fromRole && meta.toRole) {
    rows.push([
      d.change,
      fill(d.roleChange, { from: roleName(meta.fromRole), to: roleName(meta.toRole) }),
      true,
    ]);
  }
  if (meta.reason)
    rows.push([
      d.reason,
      <bdi key="reason">
        {(dict.accessReasons as Record<string, string>)[meta.reason] ??
          (t.codes as Record<string, string>)[meta.reason] ??
          meta.reason}
      </bdi>,
    ]);
  const setting = (dict.admin.settings.labels as Record<string, string>)[meta.field ?? ""];
  const plan = planChange(event, dict);
  if (plan) rows.push([d.change, <PlanChange key="plan" event={event} />, true]);
  else if (meta.field) rows.push([d.field, <bdi key="field">{setting ?? meta.field}</bdi>]);
  if (plan) {
    // Said above, in words
  } else if (meta.oldValue !== undefined && meta.newValue !== undefined)
    rows.push([
      d.change,
      <span key="values">
        <bdi>{meta.oldValue}</bdi> {locale === "ar" ? "←" : "→"} <bdi>{meta.newValue}</bdi>
      </span>,
      true,
    ]);
  else if (meta.newValue) rows.push([d.value, <bdi key="value">{meta.newValue}</bdi>]);
  if (meta.route)
    rows.push([
      d.route,
      <bdi key="route" dir="ltr">
        {meta.route}
      </bdi>,
    ]);
  if (meta.date) rows.push([d.date, <bdi key="date">{meta.date}</bdi>]);
  if (meta.teacherId) rows.push([d.teacher, <bdi key="teacher">{meta.teacherId}</bdi>]);
  if (meta.method)
    rows.push([d.confirmed, (d.methods as Record<string, string>)[meta.method] ?? meta.method]);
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
              {(t.actions as Record<string, string>)[event.action] ?? event.action}
            </h2>
            <p className="text-sm break-all text-ink-muted">
              {d.eventId} <bdi>{event._id}</bdi>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <EventChip action={event.action} />
              <RiskBadge action={event.action} />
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
        <p className="text-sm text-ink-muted">{t.noEvidence}</p>
        {event.actorId && (
          <Button variant="secondary" onClick={() => search(event.actorId!)}>
            <SearchIcon className="size-4" />
            {d.byActor}
          </Button>
        )}
        {event.targetId && event.targetId !== event.actorId && (
          <Button variant="secondary" onClick={() => search(event.targetId!)}>
            <SearchIcon className="size-4" />
            {d.onTarget}
          </Button>
        )}
        <Button variant="secondary" onClick={single}>
          <DownloadIcon className="size-4" />
          {t.single}
        </Button>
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
  rangeLabel,
  refresh,
  filters,
  onClose,
}: {
  total: number;
  rangeLabel: string;
  refresh: (truncated: boolean) => void;
  filters: AuditFilters;
  onClose: () => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.audit;
  const e = t.exportDialog;
  const [confirm, request] = useState(false),
    [format, choose] = useState("csv"),
    [reason, setReason] = useState("");
  const count = formatNumber(locale, Math.min(total, MAX_EXPORT_ROWS));

  const session = getSession();
  if (confirm && session.status === "signed-in")
    return (
      <ReauthDialog
        token={session.token}
        close={onClose}
        title={fill(e.confirm, { count })}
        summary={[rangeLabel, format.toUpperCase()].join(" · ")}
        risk={dict.admin.reauth.sensitive}
        success={format.toUpperCase()}
        operations={[{ path: "/audit-events/export", values: { ...filters, format, reason } }]}
        finish={({ truncated }) => {
          onClose();
          refresh(!!truncated);
        }}
        download={async (password, confirmationId) => {
          const result = await exportAuditEvents(session.token, filters, {
            format,
            reason,
            password,
            confirmationId,
          });
          if (!result.ok) return result;
          saveExport(result.data);
          return { ok: true, data: { truncated: result.data.truncated } };
        }}
      />
    );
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
          <Button disabled={!reason} onClick={() => request(true)}>
            <DownloadIcon className="size-5 shrink-0" />
            {fill(e.confirm, { count })}
          </Button>
        </>
      }
    >
      <p className="text-sm leading-[22px] font-medium text-ink-muted">
        {[
          rangeLabel,
          filters.action ? t.actions[filters.action] : t.allTypes,
          filters.category ? t.categories[filters.category] : null,
          filters.risk ? t.risks[filters.risk] : null,
          filters.role ? t.roles[filters.role as keyof typeof t.roles] : null,
          filters.result ? t.results[filters.result] : null,
          filters.q,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <fieldset>
        <legend className="font-bold">{e.format}</legend>
        {["csv", "json"].map((value) => (
          <label
            key={value}
            className="me-2 inline-flex cursor-pointer rounded-full border p-3 font-bold focus-within:ring has-checked:bg-secondary has-checked:text-primary"
          >
            <input
              type="radio"
              className="sr-only"
              name="format"
              checked={format === value}
              onChange={() => choose(value)}
            />
            {value === "csv" ? e.csv : t.format}
          </label>
        ))}
      </fieldset>
      <AlertBanner tone="warning">{t.warning}</AlertBanner>
      <SelectField
        id="audit-export-reason"
        label={t.reason}
        value={reason}
        onChange={(ev) => setReason(ev.target.value)}
        options={[
          { value: "", label: dict.admin.customers.select },
          ...Object.entries(t.reasons).map(([value, label]) => ({ value, label })),
        ]}
      />
      {total > MAX_EXPORT_ROWS && (
        <AlertBanner tone="warning" title={e.cappedTitle}>
          {fill(e.cappedBody, {
            total: formatNumber(locale, total),
            max: formatNumber(locale, MAX_EXPORT_ROWS),
          })}
        </AlertBanner>
      )}
    </Dialog>
  );
}
