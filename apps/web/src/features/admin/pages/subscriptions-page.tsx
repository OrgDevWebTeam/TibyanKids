import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, buttonClasses } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { field } from "@/features/admin/components/customer-actions";
import {
  readFilters,
  searchAccounts,
  writeFilters,
  type AccountFilters,
  type AccountPage,
  type AccountRow,
} from "@/features/admin/utils/subscriptions";
import { CloseIcon, InboxIcon, SearchIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useSession } from "@/shared/session/session-store";
import { Denied } from "@/features/admin/components/denied";
import { ManagePlan } from "@/features/admin/components/manage-plan";
import {
  size,
  dash,
  dot,
  colon,
  card,
  useText,
} from "@/features/admin/components/subscriptions/subscription-look";
import { Accounts } from "@/features/admin/components/subscriptions/subscription-table";

// Parents and their plans, and a window to change or cancel each. No payment is taken or given back
// here. The type and the page are in the address. The search is not, because it can be a name or an email.

export function Component() {
  const { t, admin } = useText();
  const session = useSession();
  if (session.status !== "signed-in") return null;
  if (session.account.roles.includes("platform_admin") && !session.childLogin)
    return <Subscriptions key={session.account.userId} token={session.token} />;
  return (
    <>
      <PageTitle title={admin.pages.subscriptions} />
      <h1 className="text-[2rem] font-bold">{admin.pages.subscriptions}</h1>
      <Denied title={t.denied} help={t.deniedHelp} />
    </>
  );
}

function Subscriptions({ token }: { token: string }) {
  const { pathname, search: address } = useLocation();
  const navigate = useNavigate();
  const { type, page } = readFilters(address);
  const [search, write] = useState("");
  const [revision, retry] = useState(0);
  const [managing, manage] = useState<AccountRow>();
  const term = search.trim();
  const key = JSON.stringify([term, type, page, revision]);
  const [loaded, set] = useState<{ key: string; data: AccountPage | null }>();
  // The platform's totals do not depend on the filters, so they stay while a page loads
  const [{ totals, paying, names }, keep] = useState<
    Partial<Pick<AccountPage, "totals" | "paying" | "names">>
  >({});
  const { t, admin, locale, type: nameOf } = useText(names);
  const types = totals
    ? Object.keys(totals.types)
    : ["free", ...(type && type !== "free" ? [type] : [])];

  useEffect(() => {
    let live = true;
    const timer = setTimeout(
      () => {
        const body = {
          page,
          limit: size,
          ...(term ? { search: term } : {}),
          ...(type ? { type } : {}),
        };
        void searchAccounts(token, body).then((result) => {
          // Only the latest request may change the page
          if (!live) return;
          set({ key, data: result.ok ? result.data : null });
          if (result.ok) keep(result.data);
        });
      },
      term ? 300 : 0,
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key, page, term, token, type]);

  const data = loaded?.key === key ? loaded.data : undefined;
  const failed = data === null;
  function open(next: Partial<AccountFilters>, replace = false) {
    // From the address, which changes before this page renders again
    const merged = { ...readFilters(window.location.search), page: 1, ...next };
    void navigate(pathname + writeFilters(merged), { replace, preventScrollReset: true });
  }
  // A page that no longer exists, such as one from an old address
  const last = data?.pages ?? 0;
  useEffect(() => {
    if (last > 0 && page > last)
      void navigate(pathname + writeFilters({ type, page: last }), { replace: true });
  }, [last, navigate, page, pathname, type]);

  const n = (value: number) => formatNumber(locale, value);
  const filtered = !!(term || type);
  const empty = data?.total === 0;
  const nobody = empty && !filtered;
  function clear() {
    write("");
    open({ type: "" });
  }
  const subtitle = !totals
    ? ""
    : filtered && data
      ? plural(locale, totals.accounts, t.match)
          .replace("{found}", n(data.total))
          .replace("{all}", n(totals.accounts))
      : [
          plural(locale, totals.accounts, t.accounts),
          plural(locale, totals.onPlan, t.onPlan),
          paying && t.paying.replace("{count}", n(paying.total)),
        ]
          .filter(Boolean)
          .join(dot);

  return (
    <>
      <PageTitle title={admin.pages.subscriptions} />
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[2rem] font-bold">{admin.pages.subscriptions}</h1>
          <p className="min-h-5 text-sm text-ink-muted" aria-live="polite">
            {subtitle}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            to={pathname.replace(/\/$/, "") + "/coupons"}
            className={buttonClasses("secondary")}
          >
            {admin.coupons.title}
          </Link>
          <Link to={pathname.replace(/\/$/, "") + "/plans"} className={buttonClasses("secondary")}>
            {t.editPlans}
          </Link>
        </div>
      </header>
      {!failed && !empty && (
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {types.map((name) => (
            <div key={name} className={card + " p-4"}>
              <dt className="font-bold">{nameOf(name)}</dt>
              <dd className="text-sm text-ink-muted">
                {totals ? plural(locale, totals.types[name] ?? 0, t.accounts) : dash}
              </dd>
              {paying && name !== "free" && (
                <dd className="text-sm font-bold text-success">
                  {t.paying.replace("{count}", n(paying.types[name] ?? 0))}
                </dd>
              )}
            </div>
          ))}
        </dl>
      )}
      <div className="grid gap-3 text-sm font-bold sm:grid-cols-[4fr_minmax(11rem,1fr)]">
        <label>
          {admin.customers.search}
          <span className="relative block">
            <SearchIcon className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
            <input
              className={field + " !px-10"}
              type="search"
              autoComplete="off"
              maxLength={100}
              dir="auto"
              placeholder={t.search}
              value={search}
              onChange={(e) => {
                write(e.target.value);
                if (page > 1) open({}, true);
              }}
            />
          </span>
        </label>
        <label>
          {t.type}
          <select
            className={field}
            value={type}
            onChange={(e) => open({ type: e.target.value as AccountFilters["type"] })}
          >
            <option value="">{t.all}</option>
            {types.map((name) => (
              <option key={name} value={name}>
                {nameOf(name)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {type && (
        <p className="flex">
          <span className="inline-flex items-center gap-1 rounded-full border border-primary bg-secondary ps-4 pe-1 text-sm font-bold text-on-secondary">
            {t.type + colon + nameOf(type)}
            <button
              type="button"
              aria-label={t.remove + " " + nameOf(type)}
              className={"grid size-9 place-items-center rounded-full " + FOCUS_RING}
              onClick={() => open({ type: "" })}
            >
              <CloseIcon className="size-4" />
            </button>
          </span>
        </p>
      )}
      {failed && (
        <AlertBanner tone="danger" title={t.error}>
          {t.errorHelp}{" "}
          <button
            type="button"
            className={"font-bold text-primary underline " + FOCUS_RING}
            onClick={() => retry((v) => v + 1)}
          >
            {admin.audit.retry}
          </button>
        </AlertBanner>
      )}
      {empty ? (
        <section className={card + " grid justify-items-center gap-4 px-5 py-16 text-center"}>
          <InboxIcon className="size-20 rounded-full bg-secondary p-5 text-primary" />
          <h2 className="max-w-xs text-xl font-bold">{nobody ? t.nobody : t.empty}</h2>
          <p className="max-w-xs text-sm text-ink-muted">{nobody ? t.nobodyHelp : t.emptyHelp}</p>
          {!nobody && <Button onClick={clear}>{admin.customers.clear}</Button>}
        </section>
      ) : (
        <Accounts data={data} page={page} turn={(next) => open({ page: next })} manage={manage} />
      )}
      {managing && (
        <ManagePlan
          key={managing.id}
          row={managing}
          token={token}
          close={() => manage(undefined)}
          finish={() => {
            manage(undefined);
            retry((v) => v + 1);
          }}
        />
      )}
    </>
  );
}
