import { type Dispatch, type SetStateAction, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { FlagLinks, NewFlag } from "@/features/admin/components/support-flags";
import { StaffDetail } from "@/features/admin/components/staff";
import { RoleDialog } from "@/features/admin/components/staff-role-dialog";
import { showLastActive } from "@/features/admin/components/staff-parts";
import {
  CustomerActions,
  changesOf,
  usersPath,
  type Action,
  type Outcome,
} from "@/features/admin/components/customer-actions";
import { staffRoles, type Customer } from "@/features/admin/components/customers/action-fields";
import { EyeIcon, ChevronForwardIcon, InboxIcon } from "@/shared/components/dashboard-icons";
import { AccountRecovery } from "@/features/admin/components/account-recovery";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageRange, shortId } from "@/features/admin/utils/audit-format";
import { ExportAccounts } from "@/features/admin/components/export-accounts";
import { Avatar, FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiRequest } from "@/shared/api/client";
import { useSession } from "@/shared/session/session-store";
import { AccountsHeader } from "@/features/admin/components/customers/accounts-header";
import { AccountFilters, SelectedBar } from "@/features/admin/components/customers/account-filters";
import { AccountPages } from "@/features/admin/components/customers/account-pages";
import { type Page, empty, dash, tool } from "@/features/admin/components/customers/account-look";

const limit = 8;

const tones = {
  active: "bg-success-tint text-success",
  pending: "bg-warning-tint text-warning",
  suspended: "bg-danger-tint text-danger",
  deactivated: "bg-surface-muted text-ink-muted ring-1 ring-ink-muted",
};

/** The families' and teachers' accounts. */
export function Component() {
  return <Accounts staff={false} />;
}

/** The accounts, for admins only. */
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

/** The list of the accounts, with its filters, actions and details. */
function Customers({ token, self, staff }: { staff: boolean; token: string; self: string }) {
  const { dict, locale } = useI18n();
  const { customers: t, audit, pages } = dict.admin;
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
  useCustomerList({
    invalid,
    staff,
    page,
    search,
    filters,
    role,
    status,
    token,
    setFilters,
    setResult,
    revision,
  });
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
      <AccountsHeader title={title} data={data} staff={staff} setAction={setAction} />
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
      <AccountFilters
        staff={staff}
        search={search}
        update={update}
        role={role}
        roles={roles}
        status={status}
        states={states}
        filters={filters}
      />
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
        <SelectedBar rows={rows} select={select} add={add} canAll={canAll} setAction={setAction} />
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
            {data && <AccountPages range={range} data={data} page={page} update={update} />}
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

type UseCustomerListProps = {
  invalid: boolean;
  staff: boolean;
  page: number;
  search: string;
  filters: { flag: string; search: string; role: string; status: string; page: number };
  role: string;
  status: string;
  token: string;
  setFilters: Dispatch<
    SetStateAction<{ flag: string; search: string; role: string; status: string; page: number }>
  >;
  setResult: Dispatch<
    SetStateAction<{ filters: typeof empty; revision: number; data: Page | null } | undefined>
  >;
  revision: number;
};

/** Reads the accounts that fit the filters, a moment after typing. */
function useCustomerList({
  invalid,
  staff,
  page,
  search,
  filters,
  role,
  status,
  token,
  setFilters,
  setResult,
  revision,
}: UseCustomerListProps) {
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
  }, [filters, invalid, page, revision, role, search, status, token, staff, setFilters, setResult]);
}
