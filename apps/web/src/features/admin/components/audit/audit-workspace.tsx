import { AlertBanner, Button, EmptyState } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { PageTitle } from "@/shared/components/page-title";
import {
  type AuditEvent,
  type AuditFilters,
  type AuditPage,
  MAX_EXPORT_ROWS,
  listAuditEvents,
  listCharges,
  type Charge,
  type ChargePage,
  rangeFilter,
} from "@/features/admin/api/admin-api";
import { DownloadIcon, InboxIcon, LockIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { TEACHER_CARD, TeacherPageHeader } from "@/shared/components/teacher-frame";
import { fill } from "@/shared/utils/session-format";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession, useSession } from "@/shared/session/session-store";
import { tabs, type Params, readParams } from "./audit-params";
import { Filters } from "./audit-filters";
import { EventTable } from "./audit-table";
import { Charges, ChargeDialog } from "./plan-charges";
import { LoadError, NoPermission } from "./audit-states";
import { EventDetail } from "./event-detail";
import { ExportDialog } from "./export-dialog";

type Data = { key: string; events: ApiResult<AuditPage | ChargePage>; filters: AuditFilters };
/** The audit log: the filters, the list and one event's details. */
export function AuditWorkspace() {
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
