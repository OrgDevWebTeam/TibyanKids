import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AlertBanner, Button } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { pageRange } from "@/features/admin/utils/audit-format";
import {
  NewFlag,
  flagsPath,
  statuses,
  useFlagsData,
  type FlagPage,
} from "@/features/admin/components/support-flags";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { PlusIcon, InboxIcon } from "@/shared/components/dashboard-icons";
import { empty, link, panel, dot, size, useLabels } from "./flag-parts";
import { Case } from "./flag-case";
import { FlagFilters, FlagTable } from "./flag-table";

/** The flags, with their filters. */
export function Flags({ token, self }: { token: string; self: string }) {
  const { t, c, pages, audit, locale } = useLabels();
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
      <FlagFilters search={search} update={update} priority={priority} owner={owner} data={data} />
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
        <FlagTable
          data={data}
          show={show}
          navigate={navigate}
          pathname={pathname}
          range={range}
          page={page}
          update={update}
        />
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
