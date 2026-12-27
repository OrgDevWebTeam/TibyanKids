import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertBanner } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { pageRange } from "@/features/admin/utils/audit-format";
import { field } from "@/features/admin/components/customers/action-fields";
import { changed, useFlagsData } from "@/features/admin/components/support-flags";
import { InboxIcon } from "@/shared/components/dashboard-icons";
import {
  path,
  size,
  periods,
  type ReportsPage,
  type Closed,
  empty,
  panel,
  link,
  useText,
  Kpis,
} from "./report-parts";
import { Report } from "./report-detail";
import { ReportFilters, ReportTable } from "./report-table";

/** The reports, by state and date. */
export function Reports({ token }: { token: string }) {
  const { t, admin } = useText();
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
      <ReportFilters search={search} update={update} filters={filters} status={status} />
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
        <ReportTable
          data={data}
          announce={announce}
          navigate={navigate}
          pathname={pathname}
          range={range}
          page={page}
          update={update}
        />
      )}
    </>
  );
}
