import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, buttonClasses, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange } from "@/features/admin/utils/audit-format";
import {
  NewFlag,
  flagsPath,
  priorities,
  statuses,
  useFlagsData,
  type FlagPage,
} from "@/features/admin/components/support-flags";
import { field } from "@/features/admin/components/customer-actions";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import {
  PlusIcon,
  SearchIcon,
  InboxIcon,
  ChevronBackIcon,
  ChevronForwardIcon,
} from "@/shared/components/dashboard-icons";
import {
  empty,
  link,
  tool,
  panel,
  gapLabel,
  dot,
  slash,
  size,
  useLabels,
  Account,
  Chip,
} from "./flag-parts";
import { Case } from "./flag-case";

export function Flags({ token, self }: { token: string; self: string }) {
  const { t, c, pages, audit, s, adminName, reasonOf, roleOf, locale } = useLabels();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const id =
    typeof state?.flagId === "string" && /^[a-f0-9]{24}$/i.test(state.flagId) ? state.flagId : null;
  const [filters, set] = useState(empty);
  const [adding, add] = useState(false);
  const [success, show] = useState(false);
  const { status, search, priority, owner, page } = filters;
  const params = new URLSearchParams({ page: String(page), limit: String(size) });
  if (search.trim()) params.set("search", search.trim());
  if (priority) params.set("priority", priority);
  if (owner) params.set("owner", owner);
  if (status !== "all") params.set("status", status);
  const { data, reload } = useFlagsData<FlagPage>(
    id ? "" : flagsPath + "?" + params,
    token,
    search ? 250 : 0,
  );
  function update(change: Partial<typeof empty>) {
    set({ ...filters, page: 1, ...change });
    show(false);
  }
  const filtersActive = !!(priority || owner || search.trim() || status !== "all");
  const n = (v: number) => v.toLocaleString(locale);
  const range = pageRange(page, size, data?.total ?? 0);
  const retry = (
    <AlertBanner tone="danger">
      {t.error}
      <button className={"ms-3 " + link} onClick={reload}>
        {audit.retry}
      </button>
    </AlertBanner>
  );
  if (id)
    return (
      <>
        <PageTitle title={pages.supportFlags} />
        <Link to={pathname} className={"text-start " + link}>
          {pages.supportFlags}
        </Link>
        <Case key={id} id={id} token={token} self={self} />
      </>
    );
  return (
    <>
      <PageTitle title={pages.supportFlags} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[2rem] font-bold">{pages.supportFlags}</h1>
          <p className="text-sm text-ink-muted" aria-live="polite">
            {data
              ? !data.counts.all && !filtersActive
                ? t.quiet
                : [
                    n(data.counts.all) + " " + (data.counts.all === 1 ? t.singleFlag : t.flags),
                    n(data.counts.open) + " " + t.open,
                    n(data.counts.in_progress) + " " + t.in_progress,
                  ].join(dot)
              : "—"}
          </p>
        </div>
        <Button onClick={() => add(true)}>
          <PlusIcon className="size-5" />
          {t.add}
        </Button>
      </header>
      {success && <AlertBanner tone="success">{t.added}</AlertBanner>}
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
          <select
            className={field}
            value={owner}
            onChange={(e) => update({ owner: e.target.value })}
          >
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
      <nav className="flex flex-wrap gap-2 text-sm" aria-label={c.status}>
        {(["all", ...statuses] as const).map((k) => (
          <button
            key={k}
            className={
              "rounded-full border border-ink-muted px-4 py-3 font-semibold aria-[current=page]:border-primary aria-[current=page]:bg-secondary aria-[current=page]:text-primary " +
              FOCUS_RING
            }
            aria-current={status === k ? "page" : undefined}
            onClick={() => update({ status: k })}
          >
            {t[k]}
            {dot}
            {data ? n(data.counts[k]) : "—"}
          </button>
        ))}
        {filtersActive && (
          <button className={"ms-auto " + link} onClick={() => update(empty)}>
            {c.clear}
          </button>
        )}
      </nav>
      {data === null ? (
        retry
      ) : data?.total === 0 ? (
        <section className={panel + " grid justify-items-center py-16"}>
          <InboxIcon className="size-20 rounded-full bg-secondary p-5 text-primary" />
          <h2 className="text-lg font-bold">{filtersActive ? t.filtered : t.empty}</h2>
          {!filtersActive && (
            <p className="max-w-xs text-center text-sm text-ink-muted">{t.emptyHint}</p>
          )}
        </section>
      ) : (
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
      )}
      {adding && (
        <NewFlag
          token={token}
          owners={data?.owners}
          close={() => add(false)}
          finish={() => {
            add(false);
            update(empty);
            show(true);
            reload();
          }}
        />
      )}
    </>
  );
}
