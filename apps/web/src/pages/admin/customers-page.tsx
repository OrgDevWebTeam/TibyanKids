import { useEffect, useState } from "react";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/components/page-title";
import { pageList, pageRange, shortId } from "@/features/admin/audit-format";
import {
  CustomerActions,
  field,
  usersPath,
  type Customer,
  type Action,
  type Outcome,
} from "@/features/admin/customer-actions";
import { Avatar, FOCUS_RING } from "@/features/dashboard/parent-frame";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  InboxIcon,
  UserPlusIcon,
} from "@/features/dashboard/dashboard-icons";
import { useI18n } from "@/i18n/locale-data";
import { apiRequest } from "@/lib/api/client";
import { useSession } from "@/lib/session/session-store";

type Page = {
  accounts: number;
  needAttention: number;
  total: number;
  page: number;
  pages: number;
  users: Customer[];
};
const limit = 8;
const divider = " / ";
const empty = { search: "", role: "", status: "", page: 1 };
const tones = {
  active: "bg-success-tint text-success",
  pending: "bg-warning-tint text-warning",
  suspended: "bg-danger-tint text-danger",
};
const dash = "—",
  dot = " · ";
const tool =
  "rounded-control px-3 py-2 font-bold text-primary hover:bg-surface disabled:text-ink-muted disabled:opacity-60 " +
  FOCUS_RING;

export function Component() {
  const session = useSession();
  if (
    session.status !== "signed-in" ||
    session.childLogin ||
    !session.account.roles.includes("platform_admin")
  )
    return null;
  return (
    <Customers key={session.account.userId} token={session.token} self={session.account.userId} />
  );
}

function Customers({ token, self }: { token: string; self: string }) {
  const { dict, locale } = useI18n();
  const { customers: t, audit, pages, overview } = dict.admin;
  const [filters, setFilters] = useState(empty);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState<{
    filters: typeof empty;
    revision: number;
    data: Page | null;
  }>();
  const [selected, select] = useState<string[]>([]);
  const [menu, open] = useState("");
  const [action, setAction] = useState<Action>();
  const [notice, notify] = useState<Outcome>();
  useEffect(() => notify(undefined), [locale]);
  const { search, role, status, page } = filters;
  const invalid = search.trim().length === 1;
  const data =
    result?.filters === filters && result.revision === revision ? result.data : undefined;
  useEffect(() => {
    if (invalid) return;
    let live = true;
    const timer = setTimeout(
      () => {
        const query = new URLSearchParams({
          scope: "customers",
          page: String(page),
          limit: String(limit),
        });
        if (search.trim()) query.set("search", search.trim());
        if (role) query.set("role", role);
        if (status) query.set("status", status);
        void apiRequest<Page>(usersPath + "?" + query, { token }).then((res) => {
          if (!live) return;
          if (res.ok && page > Math.max(1, res.data.pages)) {
            setFilters({ ...filters, page: Math.max(1, res.data.pages) });
            return;
          }
          setResult({ filters, revision, data: res.ok ? res.data : null });
        });
      },
      search ? 300 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [filters, invalid, page, revision, role, search, status, token]);
  function update(values: Partial<typeof empty>) {
    setFilters({ ...filters, page: 1, ...values });
    select([]);
    open("");
    notify(undefined);
  }
  const roles = { parent: audit.roles.parent, teacher: audit.roles.teacher, admin: t.admin };
  const states = { active: t.active, pending: t.pending, suspended: t.suspended };
  const chips = [
    search,
    roles[role as keyof typeof roles],
    states[status as keyof typeof states],
  ].filter(Boolean);
  const rows = data?.users.filter((row) => selected.includes(row.id)) ?? [];
  const canSuspend =
    rows.length > 0 && rows.every((row) => row.status !== "suspended" && row.id !== self);
  const range = pageRange(page, limit, data?.total ?? 0);
  const n = (v: number) => v.toLocaleString(locale);
  return (
    <>
      <PageTitle title={pages.customers} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[2rem] font-bold">{pages.customers}</h1>
          {data && (
            <p className="text-sm text-ink-muted">
              {t.accounts} {n(data.accounts)}
              {dot}
              {overview.attention} {n(data.needAttention)}
            </p>
          )}
        </div>
        <Button onClick={() => setAction({ kind: "create", rows: [] })}>
          <UserPlusIcon className="size-5" />
          {t.create}
        </Button>
      </header>
      <div className="grid grid-cols-2 gap-3 text-sm font-bold xl:grid-cols-[3fr_1fr_1fr_1fr]">
        <label>
          {t.search}
          <input
            type="search"
            autoComplete="off"
            maxLength={100}
            dir="auto"
            className={field}
            placeholder={t.hint}
            value={search}
            onChange={(e) => update({ search: e.target.value })}
          />
        </label>
        <label>
          {t.role}
          <select className={field} value={role} onChange={(e) => update({ role: e.target.value })}>
            <option value="">{t.all}</option>
            {Object.entries(roles).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.status}
          <select
            className={field}
            value={status}
            onChange={(e) => update({ status: e.target.value })}
          >
            <option value="">{t.allStates}</option>
            {Object.entries(states).map(([key, title]) => (
              <option key={key} value={key}>
                {title}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t.flag}
          <select className={field + " opacity-60"} disabled>
            <option>{t.unavailable}</option>
          </select>
        </label>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {chips.map((chip, i) => (
            <bdi
              key={i}
              className="max-w-full truncate rounded-full border border-primary bg-secondary px-4 py-2 font-bold text-on-secondary"
            >
              {chip}
            </bdi>
          ))}
          <button className={tool} onClick={() => update(empty)}>
            {t.clear}
          </button>
        </div>
      )}
      {invalid && <p role="alert">{t.min}</p>}
      {notice && (
        <AlertBanner tone={notice.ok ? "success" : "danger"}>
          <span className="[overflow-wrap:anywhere]">{notice.text}</span>
        </AlertBanner>
      )}
      {data === null && (
        <AlertBanner tone="danger">
          <strong>{t.error}</strong>
          <button className={tool} onClick={() => refresh((v) => v + 1)}>
            {audit.retry}
          </button>
        </AlertBanner>
      )}
      {rows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-control bg-secondary p-3 text-sm text-on-secondary">
          <strong>
            {t.selected} {n(rows.length)}
          </strong>
          <button className={tool + " me-auto"} onClick={() => select([])}>
            {t.clearSelection}
          </button>
          <button className={tool} title={t.unavailable} disabled>
            {t.addFlag}
          </button>
          <button
            className={tool}
            title={canSuspend ? undefined : t.onlyEligible}
            disabled={!canSuspend}
            onClick={() => setAction({ kind: "suspend", rows })}
          >
            {t.suspend}
          </button>
          <button className={tool} title={t.unavailable} disabled>
            {t.export}
          </button>
          {!canSuspend && <small>{t.onlyEligible}</small>}
        </div>
      )}
      {!invalid &&
        (data?.total === 0 ? (
          <section className="grid justify-items-center gap-4 rounded-card bg-surface px-5 py-16 text-center">
            <span className="rounded-full bg-secondary p-4 text-primary">
              <InboxIcon className="size-8" />
            </span>
            <h2 className="text-xl font-bold">{chips.length ? t.empty : t.none}</h2>
            {chips.length > 0 && <Button onClick={() => update(empty)}>{t.clear}</Button>}
          </section>
        ) : (
          <section
            className="min-w-0 overflow-hidden rounded-card border border-line bg-surface text-sm"
            aria-busy={data === undefined}
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-start [&_td]:px-2 [&_td]:py-4 xl:[&_td]:px-4 [&_th]:px-2 [&_th]:py-3 [&_th]:text-start xl:[&_th]:px-4">
                <thead className="bg-surface-muted text-xs text-ink-muted">
                  <tr>
                    <th>
                      <span className="sr-only">{t.select}</span>
                    </th>
                    {[t.id, t.name, t.role, t.state, t.last, t.flag].map((label) => (
                      <th key={label}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data === undefined &&
                    Array.from({ length: limit }, (_, i) => (
                      <tr key={i}>
                        <td colSpan={7}>
                          <Skeleton className="h-7 w-full" />
                        </td>
                      </tr>
                    ))}
                  {data?.users.map((row) => {
                    const checked = selected.includes(row.id);
                    const own = row.id === self;
                    const kind = row.status === "suspended" ? "reactivate" : "suspend";
                    return (
                      <tr
                        key={row.id}
                        className={checked ? "bg-secondary" : "hover:bg-surface-muted"}
                      >
                        <td>
                          <input
                            type="checkbox"
                            aria-label={t.select + " " + row.email}
                            className="size-5 accent-primary"
                            disabled={own}
                            checked={checked}
                            onChange={() =>
                              select(
                                checked
                                  ? selected.filter((id) => id !== row.id)
                                  : [...selected, row.id],
                              )
                            }
                          />
                        </td>
                        <td>
                          <details>
                            <summary className="cursor-pointer list-none">
                              <bdi>{shortId(row.id)}</bdi>
                            </summary>
                            <bdi className="block max-w-24 break-all select-all">{row.id}</bdi>
                          </details>
                        </td>
                        <td>
                          <div className="flex items-center gap-2">
                            <Avatar name={row.name || row.email} size="top" letters={2} />
                            <div className="max-w-60 [overflow-wrap:anywhere]">
                              <bdi className="font-bold">{row.name || dash}</bdi>
                              <bdi className="block text-xs text-ink-muted">{row.email}</bdi>
                            </div>
                          </div>
                        </td>
                        <td>
                          {row.role === "parent" || row.role === "teacher"
                            ? roles[row.role]
                            : t.admin}
                        </td>
                        <td>
                          <div
                            onBlur={(e) => {
                              if (!e.currentTarget.contains(e.relatedTarget)) open("");
                            }}
                          >
                            <button
                              className={
                                tones[row.status] +
                                " rounded-control px-2 py-1 text-xs font-bold " +
                                FOCUS_RING
                              }
                              disabled={own}
                              onKeyDown={(e) => {
                                if (e.key === "Escape") open("");
                              }}
                              aria-expanded={menu === row.id}
                              onClick={() => open(menu === row.id ? "" : row.id)}
                            >
                              {states[row.status]}
                              {!own && (
                                <ChevronForwardIcon className="ms-1 inline size-3 rotate-90" />
                              )}
                            </button>
                            {menu === row.id && (
                              <div className="mt-1 grid rounded-control border border-line bg-surface p-1 shadow-md">
                                <button
                                  className={tool}
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") open("");
                                  }}
                                  onClick={() => {
                                    open("");
                                    setAction({ kind, rows: [row] });
                                  }}
                                >
                                  {t[kind]}
                                </button>
                                <button className={tool} disabled title={t.unavailable}>
                                  {t.deactivate}
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                        <td title={t.unavailable}>{dash}</td>
                        <td title={t.unavailable}>{dash}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {data && (
              <nav aria-label={audit.pagesLabel} className="flex flex-wrap items-center gap-1 p-4">
                <bdi className="me-auto">
                  {[n(range.from), n(range.to)].join("–") + divider + n(data.total)}
                </bdi>
                <button
                  className={tool}
                  disabled={page <= 1}
                  aria-label={audit.previous}
                  onClick={() => update({ page: page - 1 })}
                >
                  <ChevronBackIcon className="size-4 rtl:rotate-180" />
                </button>
                {pageList(page, data.pages).map((p, i) =>
                  p === "gap" ? (
                    <span key={"gap" + i}>{dash}</span>
                  ) : (
                    <button
                      className={tool + " aria-current:bg-secondary"}
                      key={p}
                      aria-current={page === p ? "page" : undefined}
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
                  <ChevronForwardIcon className="size-4 rtl:rotate-180" />
                </button>
              </nav>
            )}
          </section>
        ))}
      {action && (
        <CustomerActions
          token={token}
          action={action}
          close={() => setAction(undefined)}
          finish={(outcome) => {
            setAction(undefined);
            select([]);
            notify(outcome);
            refresh((v) => v + 1);
          }}
        />
      )}
    </>
  );
}
