import type { NavigateFunction } from "react-router";
import type { Dispatch, SetStateAction } from "react";
import { buttonClasses, Skeleton } from "@tibyan/ui";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList } from "@/features/admin/utils/audit-format";
import { priorities, type FlagPage } from "@/features/admin/components/support-flags";
import { field } from "@/features/admin/components/customers/action-fields";
import { Avatar } from "@/shared/components/frame-look";
import {
  SearchIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
} from "@/shared/components/dashboard-icons";
import { type empty, tool, gapLabel, slash, size, useLabels, Account, Chip } from "./flag-parts";

type FlagFiltersProps = {
  search: string;
  update: (change: Partial<typeof empty>) => void;
  priority: string;
  owner: string;
  data: FlagPage | null | undefined;
};

/** The search and the filters. */
export function FlagFilters({ search, update, priority, owner, data }: FlagFiltersProps) {
  const { t, c, adminName } = useLabels();
  return (
    <div className="grid grid-cols-2 gap-3 text-sm font-bold lg:grid-cols-[4fr_1fr_1fr]">
      <label className="col-span-2 lg:col-span-1">
        {c.search}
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
        {t.priority}
        <select
          className={field}
          value={priority}
          onChange={(e) => update({ priority: e.target.value })}
        >
          <option value="">{t.any}</option>
          {priorities.map((p) => (
            <option key={p} value={p}>
              {t[p]}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t.owner}
        <select className={field} value={owner} onChange={(e) => update({ owner: e.target.value })}>
          <option value="">{t.anyone}</option>
          <option value="unassigned">{t.unassigned}</option>
          {data?.owners.map((o) => (
            <option key={o.id} value={o.id}>
              {adminName(o)}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

type FlagTableProps = {
  data: FlagPage | undefined;
  show: Dispatch<SetStateAction<boolean>>;
  navigate: NavigateFunction;
  pathname: string;
  range: { from: number; to: number };
  page: number;
  update: (change: Partial<typeof empty>) => void;
};

/** The flags, with their pages. */
export function FlagTable({ data, show, navigate, pathname, range, page, update }: FlagTableProps) {
  const { t, c, audit, s, adminName, reasonOf, roleOf, locale } = useLabels();
  const n = (v: number) => v.toLocaleString(locale);
  return (
    <section
      className="min-w-0 overflow-hidden rounded-card border border-line bg-surface text-sm"
      aria-busy={!data}
    >
      <ResizableTable
        name="support-flags"
        className="w-full min-w-[625px] max-lg:text-xs [&_td]:px-2 [&_td]:py-4 lg:[&_td]:px-4 [&_th]:px-2 [&_th]:py-3 [&_th]:text-start lg:[&_th]:px-4"
      >
        <thead className="bg-surface-muted text-xs text-ink-muted">
          <tr>
            {[t.user, t.reason, t.priority, t.owner, c.status, t.date, s.details].map((h) => (
              <th key={h}>{h === s.details ? <span className="sr-only">{h}</span> : h}</th>
            ))}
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
                <div className="flex items-center gap-2">
                  {row.target.name && <Avatar name={row.target.name} size="top" letters={2} />}
                  <div>
                    <div className="max-w-36 font-bold break-words">
                      <Account target={row.target} />
                    </div>
                    <small>{roleOf(row.target)}</small>
                  </div>
                </div>
              </td>
              <td className="max-w-52 break-words">
                <span className="block">
                  <bdi>{reasonOf(row)}</bdi>
                </span>
                {row.automatic && <small className="text-ink-muted">{t.system}</small>}
              </td>
              <td>
                <Chip value={row.priority} />
              </td>
              <td className="max-w-32 break-words">
                {row.owner ? adminName(row.owner) : t.unassigned}
              </td>
              <td>
                <Chip value={row.status} />
              </td>
              <td>
                <time dateTime={row.createdAt}>
                  {new Date(row.createdAt).toLocaleDateString(locale, {
                    day: "numeric",
                    month: "short",
                  })}
                </time>
              </td>
              <td>
                <button
                  aria-label={t.view + " " + reasonOf(row)}
                  className={buttonClasses("secondary") + " !min-h-10 !px-4 !py-1"}
                  onClick={() => {
                    show(false);
                    void navigate(pathname, { state: { flagId: row.id } });
                  }}
                >
                  {t.view}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </ResizableTable>
      {data && (
        <nav aria-label={audit.pagesLabel} className="flex flex-wrap items-center gap-1 p-3">
          <bdi className="me-auto">
            {[n(range.from), n(range.to)].join("–") + slash + n(data.total)}
          </bdi>
          <button
            className={tool}
            disabled={page <= 1}
            aria-label={audit.previous}
            onClick={() => update({ page: page - 1 })}
          >
            <ChevronBackIcon className="size-4" />
          </button>
          {pageList(page, data.pages).map((p, i) =>
            p === "gap" ? (
              <span key={"gap" + i}>{gapLabel}</span>
            ) : (
              <button
                key={p}
                className={tool}
                aria-current={p === page ? "page" : undefined}
                onClick={() => update({ page: p })}
              >
                {n(p)}
              </button>
            ),
          )}
          <button
            className={tool}
            disabled={page >= data.pages}
            aria-label={audit.next}
            onClick={() => update({ page: page + 1 })}
          >
            <ChevronForwardIcon className="size-4" />
          </button>
        </nav>
      )}
    </section>
  );
}
