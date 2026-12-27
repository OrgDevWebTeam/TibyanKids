import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { ResizableTable } from "@/shared/components/resizable-table";
import { pageList, pageRange } from "@/features/admin/utils/audit-format";
import { field } from "@/features/admin/components/customer-actions";
import {
  formatAmount,
  readFilters,
  searchAccounts,
  writeFilters,
  type AccountFilters,
  type AccountPage,
  type AccountRow,
  type AccountType,
  type PlanNames,
  type UsedCoupon,
} from "@/features/admin/utils/subscriptions";
import {
  ChevronBackIcon,
  ChevronForwardIcon,
  CloseIcon,
  InboxIcon,
  SearchIcon,
} from "@/shared/components/dashboard-icons";
import { Avatar, FOCUS_RING } from "@/shared/components/parent-frame";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import { Denied } from "@/features/admin/components/denied";
import { ManagePlan } from "@/features/admin/components/manage-plan";

// Parents and their plans, and a window to change or cancel each. No payment is taken or given back
// here. The type and the page are in the address. The search is not, because it can be a name or an email.

const size = 8;
const dash = "—",
  dot = " · ",
  gap = "…",
  colon = ": ";
const card = "min-w-0 rounded-card border border-line bg-surface";
const tool =
  "rounded-control px-3 py-2 font-bold text-primary disabled:opacity-50 aria-[current=page]:bg-secondary " +
  FOCUS_RING;
const BADGES: Record<AccountType, string | undefined> = {
  free: "bg-surface-muted text-ink",
  starter: "bg-info-tint text-info",
  family: "bg-secondary text-on-secondary",
  family_plus: "bg-warning-tint text-warning",
  custom: "bg-success-tint text-success",
};

function useText(plans: PlanNames = {}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.subscriptions;
  const names: Record<string, string> = { ...dict.subscription.names, ...t.types };
  const type = (name: AccountType) => plans[name]?.[locale] ?? names[name] ?? name;
  return { t, admin: dict.admin, per: dict.subscription.per, locale, type };
}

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

function Accounts({
  data,
  page,
  turn,
  manage,
}: {
  /** undefined while it loads, null when it failed: then only the header is left. */
  data: AccountPage | null | undefined;
  page: number;
  turn: (page: number) => void;
  manage: (row: AccountRow) => void;
}) {
  const { t, admin, locale } = useText();
  const n = (value: number) => formatNumber(locale, value);
  const range = pageRange(page, size, data?.total ?? 0);
  return (
    <section className={card + " overflow-hidden text-sm"} aria-busy={data === undefined}>
      <ResizableTable
        name="subscriptions"
        className="w-full min-w-[1080px] max-lg:text-xs [&_td]:px-2 [&_td]:py-3 lg:[&_td]:px-4 [&_th]:px-2 [&_th]:py-3 [&_th]:text-start lg:[&_th]:px-4"
      >
        <caption className="sr-only">{admin.pages.subscriptions}</caption>
        <thead className="bg-surface-muted text-xs text-ink-muted">
          <tr>
            {[t.id, t.name, t.type, t.started, t.pays, t.paidBy, t.receipt, t.manage.column].map(
              (label) => (
                <th key={label} scope="col">
                  {label}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {data === undefined &&
            Array.from({ length: size }, (_, i) => (
              <tr key={i}>
                {Array.from({ length: 8 }, (_, cell) => (
                  <td key={cell}>
                    <Skeleton className="h-6 w-full motion-reduce:animate-none" />
                  </td>
                ))}
              </tr>
            ))}
          {data?.items.map((row) => (
            <Account
              key={row.id}
              row={row}
              timeZone={data.timeZone}
              names={data.names}
              manage={manage}
            />
          ))}
        </tbody>
      </ResizableTable>
      {data === undefined ? (
        <p role="status" className="p-4 text-ink-muted">
          {t.loading}
        </p>
      ) : (
        data && (
          <nav
            aria-label={admin.audit.pagesLabel}
            className="flex flex-wrap items-center gap-1 p-3"
          >
            <span className="me-auto text-ink-muted">
              {admin.reports.showing} <bdi>{[n(range.from), n(range.to)].join("–")}</bdi>{" "}
              {admin.reports.of} {n(data.total)}
            </span>
            <button
              className={tool}
              disabled={page <= 1}
              aria-label={admin.audit.previous}
              onClick={() => turn(page - 1)}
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
                  onClick={() => turn(item)}
                >
                  {n(item)}
                </button>
              ),
            )}
            <button
              className={tool}
              disabled={page >= data.pages}
              aria-label={admin.audit.next}
              onClick={() => turn(page + 1)}
            >
              <ChevronForwardIcon className="size-4" />
            </button>
          </nav>
        )
      )}
    </section>
  );
}

function Account({
  row,
  timeZone,
  names,
  manage,
}: {
  row: AccountRow;
  timeZone: string;
  names: PlanNames | undefined;
  manage: (row: AccountRow) => void;
}) {
  const { t, admin, per, locale, type } = useText(names);
  // A plan an admin gave has no payments either
  const granted = row.state === "granted";
  const free = row.type === "free" || granted;
  // Each fact is said once: when the receipt is of the payment that activated the plan, its day and its
  // coupon are already beside it, and a next payment of the usual price needs only its day
  const activated =
    row.activated ?? (row.paymentStartedAt ? { at: row.paymentStartedAt, coupon: null } : null);
  const sameReceipt = !free && !!activated && activated.at === row.receipt?.paidAt;
  const usualPrice = row.nextPayment?.amount === row.pays?.amount;
  const day = (at: string) => (
    <time dateTime={at}>
      {new Date(at).toLocaleDateString(locale === "ar" ? "ar-u-nu-latn" : "en-GB", {
        timeZone,
        day: "numeric",
        month: "short",
        year: "numeric",
      })}
    </time>
  );
  const couponText = ({ code, percent }: UsedCoupon) =>
    admin.coupons.line.replace("{code}", code).replace("{percent}", formatNumber(locale, percent));
  const unavailable = <span className="text-ink-muted">{admin.customers.unavailable}</span>;
  return (
    <tr className="hover:bg-surface-muted">
      <td>
        {/* All of it on one line; in a column made narrower it wraps, never cut */}
        <bdi className="text-xs whitespace-nowrap tabular-nums select-all in-data-resized:whitespace-normal">
          {row.id}
        </bdi>
      </td>
      <td>
        <div className="flex items-center gap-2">
          <Avatar name={row.name ?? "?"} size="top" letters={2} />
          <div className="max-w-52 min-w-24 [overflow-wrap:anywhere] in-data-resized:min-w-0">
            <span className="block font-bold">
              <bdi>{row.name ?? admin.customers.unavailable}</bdi>
            </span>
            <span className="text-xs text-ink-muted">{admin.audit.roles.parent}</span>
          </div>
        </div>
      </td>
      <td>
        <span
          className={
            "inline-block rounded-md px-2 py-1 text-xs font-bold whitespace-nowrap " +
            (BADGES[row.type] ?? "bg-surface-muted text-ink")
          }
        >
          {type(row.type)}
        </span>
        {row.state && row.state !== "active" && (
          <span className="mt-1 block text-xs text-ink-muted">{t.states[row.state]}</span>
        )}
      </td>
      <td className="whitespace-nowrap">
        {activated ? (
          <>
            {day(activated.at)}
            {activated.coupon && (
              <span className="block max-w-36 text-xs whitespace-normal text-success">
                {(activated.coupon.percent === 100 ? t.byCoupon : t.withCoupon) +
                  colon +
                  couponText(activated.coupon)}
              </span>
            )}
            {activated.coupon?.percent === 100 && row.paymentStartedAt && (
              <span className="block text-xs text-ink-muted">
                {t.payingSince} {day(row.paymentStartedAt)}
              </span>
            )}
          </>
        ) : (
          <span className="text-ink-muted">
            {free ? dash : row.state === "trialing" ? t.afterTrial : t.notStarted}
          </span>
        )}
      </td>
      <td className="whitespace-nowrap">
        {row.pays ? (
          <>
            <bdi>{formatAmount(locale, row.pays.amount, row.pays.currency)}</bdi>
            {row.pays.cycle && " " + per[row.pays.cycle]}
            {row.nextPayment && (
              <span className="block text-xs text-ink-muted">
                {t.nextCoupon + colon}
                {!usualPrice && (
                  <>
                    <bdi>
                      {formatAmount(locale, row.nextPayment.amount, row.nextPayment.currency)}
                    </bdi>
                    {dot}
                  </>
                )}
                {day(row.nextPayment.at)}
              </span>
            )}
            {row.nextCoupon && (
              <span className="block text-xs text-success">
                {(row.nextPayment ? t.withCoupon : t.nextCoupon) +
                  colon +
                  couponText(row.nextCoupon)}
              </span>
            )}
          </>
        ) : (
          unavailable
        )}
      </td>
      <td>
        {free ? (
          <span className="font-bold">{t.noPayment}</span>
        ) : row.method ? (
          <div className="max-w-52 min-w-24 [overflow-wrap:anywhere] in-data-resized:min-w-0">
            <span className="block font-bold">{t.methods[row.method.provider]}</span>
            <span className="block text-xs text-ink-muted">
              <bdi>{row.method.label}</bdi>
            </span>
            {row.payer?.name && row.payer.name !== row.name && (
              <span className="block text-xs text-ink-muted">
                {t.billedTo} <bdi>{row.payer.name}</bdi>
              </span>
            )}
          </div>
        ) : (
          unavailable
        )}
      </td>
      <td className="whitespace-nowrap">
        {row.receipt ? (
          <>
            <span className="block font-bold tabular-nums">
              <bdi className="select-all">{row.receipt.number}</bdi>
            </span>
            <span className="text-xs text-ink-muted">
              {!sameReceipt && day(row.receipt.paidAt)}
              {row.receipt.refunded && (sameReceipt ? "" : dot) + t.refunded}
            </span>
            {typeof row.receipt.amount === "number" && (
              <span className="block text-xs">
                {t.charged + colon}
                <bdi className="font-bold">
                  {formatAmount(locale, row.receipt.amount, row.receipt.currency ?? "USD")}
                </bdi>
              </span>
            )}
            {row.receipt.coupon && !sameReceipt && (
              <span className="block text-xs text-success">{couponText(row.receipt.coupon)}</span>
            )}
          </>
        ) : (
          <span className="text-ink-muted">{t.noReceipt}</span>
        )}
      </td>
      <td>
        <button
          type="button"
          className={tool}
          aria-label={t.manage.open + colon + (row.name ?? row.id)}
          onClick={() => manage(row)}
        >
          {t.manage.open}
        </button>
      </td>
    </tr>
  );
}
