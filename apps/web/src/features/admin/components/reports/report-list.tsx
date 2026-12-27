import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertBanner, Skeleton, buttonClasses } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange } from "@/features/admin/utils/audit-format";
import { field } from "@/features/admin/components/customer-actions";
import { changed, useFlagsData } from "@/features/admin/components/support-flags";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  InboxIcon,
  SearchIcon,
} from "@/shared/components/dashboard-icons";
import {
  path,
  size,
  periods,
  statuses,
  type ReportsPage,
  type Closed,
  empty,
  panel,
  link,
  tool,
  gap,
  useText,
  day,
  Reporter,
  Chip,
  Kpis,
} from "./report-parts";
import { Report } from "./report-detail";

export function Reports({ token }: { token: string }) {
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
