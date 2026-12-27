import type { NavigateFunction } from "react-router";
import type { Dispatch, SetStateAction } from "react";
import { Skeleton, buttonClasses } from "@tibyan/ui";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList } from "@/features/admin/utils/audit-format";
import { field } from "@/features/admin/components/customers/action-fields";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  SearchIcon,
} from "@/shared/components/dashboard-icons";
import {
  size,
  statuses,
  type ReportsPage,
  type Closed,
  type empty,
  tool,
  gap,
  useText,
  day,
  Reporter,
  Chip,
} from "./report-parts";

type ReportFiltersProps = {
  search: string;
  update: (change: Partial<typeof empty>) => void;
  filters: { days: string; search: string; role: string; status: string; page: number };
  status: string;
};

/** The search and the filters. */
export function ReportFilters({ search, update, filters, status }: ReportFiltersProps) {
  const { t, admin } = useText();
  return (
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
  );
}

type ReportTableProps = {
  data: ReportsPage | undefined;
  announce: Dispatch<SetStateAction<Closed | undefined>>;
  navigate: NavigateFunction;
  pathname: string;
  range: { from: number; to: number };
  page: number;
  update: (change: Partial<typeof empty>) => void;
};

/** The reports, with their pages. */
export function ReportTable({
  data,
  announce,
  navigate,
  pathname,
  range,
  page,
  update,
}: ReportTableProps) {
  const { t, admin, locale, n, name, type } = useText();
  return (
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
        <nav aria-label={admin.audit.pagesLabel} className="flex flex-wrap items-center gap-1 p-3">
          <span className="me-auto text-ink-muted">
            {t.showing} <bdi>{[n(range.from), n(range.to)].join("–")}</bdi> {t.of} {n(data.total)}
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
  );
}
