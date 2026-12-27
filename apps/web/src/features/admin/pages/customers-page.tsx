import { Link, useLocation, useNavigate } from "react-router";
import { FlagLinks, NewFlag } from "@/features/admin/components/support-flags";
import { StaffDetail } from "@/features/admin/components/staff";
import { RoleDialog } from "@/features/admin/components/staff-role-dialog";
import { showLastActive } from "@/features/admin/components/staff-parts";
import { staffRoles } from "@/features/admin/components/customer-actions";
import { EyeIcon } from "@/shared/components/dashboard-icons";
import { useEffect, useState } from "react";
import { AccountRecovery } from "@/features/admin/components/account-recovery";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange, shortId } from "@/features/admin/utils/audit-format";
import {
  CustomerActions,
  changesOf,
  field,
  usersPath,
  type Customer,
  type Action,
  type Outcome,
} from "@/features/admin/components/customer-actions";
import { ExportAccounts } from "@/features/admin/components/export-accounts";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  InboxIcon,
  UserPlusIcon,
} from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";

type Page = {
  accounts: number;
  roleCounts?: Record<string, number>;
  needAttention: number;
  total: number;
  page: number;
  pages: number;
  users: Customer[];
};
const limit = 8;
const divider = " / ";
const empty = { flag: "", search: "", role: "", status: "", page: 1 };
const tones = {
  active: "bg-success-tint text-success",
  pending: "bg-warning-tint text-warning",
  suspended: "bg-danger-tint text-danger",
  deactivated: "bg-surface-muted text-ink-muted ring-1 ring-ink-muted",
};
const dash = "—",
  dot = " · ";
const tool =
  "rounded-control px-3 py-2 font-bold text-primary hover:bg-surface disabled:text-ink-muted disabled:opacity-60 " +
  FOCUS_RING;

export function Component() {
  return <Accounts staff={false} />;
}
export function Accounts({ staff }: { staff: boolean }) {
  const session = useSession();
  if (
    session.status !== "signed-in" ||
    session.childLogin ||
    !session.account.roles.includes("platform_admin")
  )
    return null;
  return (
    <Customers
      staff={staff}
      key={session.account.userId}
      token={session.token}
      self={session.account.userId}
    />
  );
}

function Customers({ token, self, staff }: { staff: boolean; token: string; self: string }) {
  const { dict, locale } = useI18n();
  const { customers: t, audit, pages, overview } = dict.admin;
  const s = dict.admin.staffModule;
  const title = staff ? pages.staff : pages.customers;
  const { state, pathname } = useLocation();
  const navigate = useNavigate();
  const detail =
    typeof state?.accountDetail === "string" && /^[a-f0-9]{24}$/i.test(state.accountDetail)
      ? state.accountDetail
      : undefined;
  function view(id: string) {
    void navigate(pathname, { state: { accountDetail: id } });
  }
  const [proposal, propose] = useState<{ row: Customer; role: string }>();
  const [adding, add] = useState(false);
  const f = dict.admin.flags;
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
          scope: staff ? "staff" : "customers",
          page: String(page),
          limit: String(limit),
        });
        if (search.trim()) query.set("search", search.trim());
        if (filters.flag) query.set("flag", filters.flag);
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
  }, [filters, invalid, page, revision, role, search, status, token, staff]);
  function update(values: Partial<typeof empty>) {
    setFilters({ ...filters, page: 1, ...values });
    select([]);
    open("");
    notify(undefined);
  }
  const roles: Record<string, string> = {
    teacher: audit.roles.teacher,
    content_admin: audit.roles.content_admin,
    reviewer: t.reviewer,
    platform_admin: audit.roles.platform_admin,
  };
  const states = {
    active: t.active,
    pending: t.pending,
    suspended: t.suspended,
    deactivated: t.deactivated,
  };
  const chips = [
    search,
    roles[role as keyof typeof roles],
    states[status as keyof typeof states],
    filters.flag && f[filters.flag as "open" | "in_progress" | "none"],
  ].filter(Boolean);
  const rows = data?.users.filter((row) => selected.includes(row.id)) ?? [];
  const canAll = (kind: "suspend" | "deactivate") =>
    rows.length > 0 && rows.every((row) => changesOf[row.status].includes(kind) && row.id !== self);
  const range = pageRange(page, limit, data?.total ?? 0);
  const n = (v: number) => v.toLocaleString(locale);
  function finish(outcome: Outcome) {
    setAction(undefined);
    propose(undefined);
    select([]);
    notify(outcome);
    // The page of an account that is gone has nothing to show
    if (outcome.deleted && detail) void navigate(pathname, { replace: true });
    refresh((v) => v + 1);
  }
  const [inviting, invite] = useState(false);
  async function resend(row: Customer) {
    if (inviting) return;
    invite(true);
    notify(undefined);
    const sent = await apiRequest(usersPath + "/" + row.id + "/invite", { token, method: "POST" });
    invite(false);
    notify({
      ok: sent.ok,
      text: sent.ok
        ? t.invited.replace("{email}", "\u2068" + row.email + "\u2069")
        : sent.error.kind === "rate-limited"
          ? t.limited
          : sent.error.kind === "conflict"
            ? t.conflict
            : t.inviteFailed,
    });
  }
  const banner = notice && (
    <AlertBanner tone={notice.ok ? "success" : "danger"}>
      <span className="break-all">{notice.text}</span>
      {notice.hasDependencies && <span className="block">{s.impact}</span>}
      {notice.auditId && (
        <Link
          className="mx-2 underline"
          to={"/" + locale + "/admin/audit"}
          state={{ auditId: notice.auditId }}
        >
          {s.record} <bdi>{shortId(notice.auditId)}</bdi>
        </Link>
      )}
    </AlertBanner>
  );
  const dialog =
    action &&
    (action.kind === "export" ? (
      <ExportAccounts
        token={token}
        rows={action.rows}
        close={() => setAction(undefined)}
        finish={finish}
      />
    ) : (
      <CustomerActions
        staff={staff}
        token={token}
        action={{ kind: action.kind, rows: action.rows }}
        close={() => setAction(undefined)}
        finish={finish}
      />
    ));
  if (detail && !staff && state?.recovery)
    return (
      <>
        <PageTitle title={dict.admin.recovery.title} />
        <AccountRecovery
          key={detail}
          token={token}
          userId={detail}
          flagId={typeof state.flagId === "string" ? state.flagId : undefined}
          back={() => view(detail)}
        />
      </>
    );
  if (detail)
    return (
      <>
        <PageTitle title={title} />
        {banner}
        <StaffDetail
          avatar={(name) => <Avatar name={name} size="top" letters={2} />}
          key={detail + revision}
          id={detail}
          self={self}
          token={token}
          origin={title}
          customer={!staff}
          back={() => void navigate(-1)}
          act={setAction}
          invite={staff ? (row) => void resend(row) : undefined}
          inviting={inviting}
          recover={
            staff
              ? undefined
              : () =>
                  void navigate(pathname, {
                    state: { accountDetail: detail, recovery: true },
                  })
          }
        />
        {dialog}
      </>
    );
  return (
    <>
      <PageTitle title={title} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[2rem] font-bold">{title}</h1>
          {data && (
            <p className="text-sm text-ink-muted">
              {t.accounts} {n(data.accounts)}
              {staff ? (
                s.subtitle
              ) : (
                <>
                  {dot}
                  {overview.attention} {n(data.needAttention)}
                </>
              )}
            </p>
          )}
        </div>
        {staff && (
          <Button onClick={() => setAction({ kind: "create", rows: [] })}>
            <UserPlusIcon className="size-5" />
            {t.create}
          </Button>
        )}
      </header>
      {banner}
      {staff && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {staffRoles.map((r) => (
            <section key={r} className="rounded-card border border-line bg-surface p-4">
              <h2 className="font-bold">{roles[r]}</h2>
              {data === undefined ? (
                <Skeleton className="mt-2 h-4 w-14" />
              ) : (
                <p className="text-sm text-ink-muted">
                  {data?.roleCounts ? n(data.roleCounts[r] ?? 0) : dash}
                </p>
              )}
            </section>
          ))}
        </div>
      )}
      <div
        className={
          "grid grid-cols-2 gap-3 text-sm font-bold " +
          (staff
            ? "xl:grid-cols-[3fr_1fr_1fr_1fr]"
            : "xl:grid-cols-[3fr_1fr_1fr] [&>:first-child]:max-xl:col-span-2")
        }
      >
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
        {staff && (
          <label>
            {t.role}
            <select
              className={field}
              value={role}
              onChange={(e) => update({ role: e.target.value })}
            >
              <option value="">{t.all}</option>
              {Object.entries(roles).map(([key, title]) => (
                <option key={key} value={key}>
                  {title}
                </option>
              ))}
            </select>
          </label>
        )}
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
          <select
            className={field}
            value={filters.flag}
            onChange={(e) => update({ flag: e.target.value })}
          >
            <option value="">{f.any}</option>
            <option value="open">{f.open}</option>
            <option value="in_progress">{f.in_progress}</option>
            <option value="none">{f.none}</option>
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

      {data === null && (
        <AlertBanner tone="danger">
          <strong>{staff ? s.error : t.error}</strong>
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
          <button className={tool} onClick={() => add(true)}>
            {t.addFlag}
          </button>
          {(["suspend", "deactivate"] as const).map((kind) => (
            <button
              key={kind}
              className={tool}
              disabled={!canAll(kind)}
              onClick={() => setAction({ kind, rows })}
            >
              {t[kind]}
            </button>
          ))}
          <button className={tool} onClick={() => setAction({ kind: "export", rows })}>
            {t.export}
          </button>
          {!canAll("suspend") && <small>{t.onlyEligible}</small>}
        </div>
      )}
      {!invalid &&
        (data?.total === 0 ? (
          <section className="grid justify-items-center gap-4 rounded-card bg-surface px-5 py-16 text-center">
            <span className="rounded-full bg-secondary p-4 text-primary">
              <InboxIcon className="size-8" />
            </span>
            <h2 className="text-xl font-bold">
              {staff ? s.empty : chips.length ? t.empty : t.none}
            </h2>
            {chips.length > 0 && <Button onClick={() => update(empty)}>{t.clear}</Button>}
          </section>
        ) : (
          <section
            className="min-w-0 overflow-hidden rounded-card border border-line bg-surface text-sm"
            aria-busy={data === undefined}
          >
            <ResizableTable
              // "ids": widths saved when the ID was shortened do not fit the whole one
              name={staff ? "staff.ids" : "customers.ids"}
              className={
                "w-full min-w-[640px] text-start [&_td]:px-2 [&_td]:py-4 [&_th]:px-2 [&_th]:py-3 [&_th]:text-start " +
                // Staff has more columns: on a laptop the room goes to the names and emails
                (staff
                  ? "min-[1440px]:[&_td]:px-4 min-[1440px]:[&_th]:px-4"
                  : "xl:[&_td]:px-4 xl:[&_th]:px-4")
              }
            >
              <thead className="bg-surface-muted text-xs text-ink-muted">
                <tr>
                  {!staff && (
                    <th>
                      <span className="sr-only">{t.select}</span>
                    </th>
                  )}
                  {[
                    t.id,
                    t.name,
                    ...(staff ? [t.role] : []),
                    t.state,
                    t.last,
                    t.flag,
                    ...(staff ? [s.change, s.details] : []),
                  ].map((label) => (
                    <th key={label}>{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data === undefined &&
                  Array.from({ length: limit }, (_, i) => (
                    <tr key={i}>
                      <td colSpan={staff ? 8 : 6}>
                        <Skeleton className="h-7 w-full" />
                      </td>
                    </tr>
                  ))}
                {data?.users.map((row) => {
                  const checked = selected.includes(row.id);
                  const own = row.id === self;
                  return (
                    <tr
                      key={row.id}
                      className={checked ? "bg-secondary" : "hover:bg-surface-muted"}
                    >
                      {!staff && (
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
                      )}
                      <td>
                        {/* All of it on one line; in a column made narrower it wraps, never cut */}
                        <bdi className="text-xs whitespace-nowrap tabular-nums select-all in-data-resized:whitespace-normal">
                          {row.id}
                        </bdi>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <Avatar name={row.name || row.email} size="top" letters={2} />
                          <div className="max-w-60 [overflow-wrap:anywhere]">
                            <bdi className="font-bold">{row.name || dash}</bdi>
                            <bdi className="block text-xs text-ink-muted">{row.email}</bdi>
                            {!staff && (
                              <button
                                className={"text-xs font-bold text-primary underline " + FOCUS_RING}
                                aria-label={s.view + " " + row.email}
                                onClick={() => {
                                  notify(undefined);
                                  view(row.id);
                                }}
                              >
                                {s.view}
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                      {staff && <td>{roles[row.role]}</td>}
                      <td>
                        <div
                          onBlur={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget)) open("");
                          }}
                        >
                          <button
                            className={
                              tones[row.status] +
                              " rounded-control px-2 py-1 text-xs font-bold whitespace-nowrap " +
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
                              {staff && row.status === "pending" && (
                                <button
                                  className={tool}
                                  disabled={inviting}
                                  onKeyDown={(e) => {
                                    if (e.key === "Escape") open("");
                                  }}
                                  onClick={() => {
                                    open("");
                                    void resend(row);
                                  }}
                                >
                                  {t.invite}
                                </button>
                              )}
                              {changesOf[row.status].map((kind) => (
                                <button
                                  key={kind}
                                  className={
                                    kind === "delete"
                                      ? tool.replace("text-primary", "text-danger")
                                      : tool
                                  }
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
                              ))}
                            </div>
                          )}
                        </div>
                      </td>
                      <td>
                        {row.lastActiveAt ? (
                          <time dateTime={row.lastActiveAt}>
                            {showLastActive(locale, row.lastActiveAt)}
                          </time>
                        ) : (
                          <span title={t.unavailable}>{dash}</span>
                        )}
                      </td>
                      <td>
                        <FlagLinks flags={row.flags} />
                      </td>
                      {staff && (
                        <>
                          <td>
                            {row.role === "platform_admin" ? (
                              dash
                            ) : (
                              <select
                                aria-label={s.change + " " + row.email}
                                className="max-w-28 rounded-control bg-surface py-2 text-xs"
                                value=""
                                onChange={(e) => propose({ row, role: e.target.value })}
                              >
                                <option value="" disabled>
                                  {s.change}
                                </option>
                                {staffRoles.map((r) => (
                                  <option key={r} value={r} disabled={r === row.role}>
                                    {roles[r]}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td>
                            <button
                              className={tool}
                              aria-label={s.details + " " + row.email}
                              onClick={() => {
                                notify(undefined);
                                view(row.id);
                              }}
                            >
                              <EyeIcon className="size-5" />
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </ResizableTable>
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
                  <ChevronBackIcon className="size-4" />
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
                  <ChevronForwardIcon className="size-4" />
                </button>
              </nav>
            )}
          </section>
        ))}
      {adding && rows.length > 0 && (
        <NewFlag
          token={token}
          rows={rows}
          close={() => add(false)}
          finish={() => {
            add(false);
            finish({ ok: true, text: f.added });
          }}
        />
      )}
      {dialog}
      {staff && proposal && (
        <RoleDialog
          token={token}
          self={self}
          initial={proposal}
          close={() => propose(undefined)}
          finish={finish}
        />
      )}
    </>
  );
}
