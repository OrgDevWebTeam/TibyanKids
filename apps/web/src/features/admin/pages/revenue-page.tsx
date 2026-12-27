import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { field } from "@/features/admin/components/customer-actions";
import {
  NAMED,
  dayProblem,
  getRevenue,
  growth,
  isPeriod,
  readChoice,
  showDay,
  showMonths,
  showRange,
  writeChoice,
  type Choice,
  type Days,
  type Revenue,
  type Values,
} from "@/features/admin/utils/revenue";
import { formatAmount } from "@/features/admin/utils/subscriptions";
import {
  ChartColumnIcon,
  ChevronDownIcon,
  CircleAlertIcon,
  CreditCardIcon,
  InboxIcon,
  UserIcon,
  UsersIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import { Denied } from "@/features/admin/components/denied";
import { RevenueChart } from "@/features/admin/components/revenue-chart";
import { RevenuePayments } from "@/features/admin/components/revenue-payments";

// What the platform received (docs/contracts/admin-revenue.md). The period is in the
// address. All the numbers of a page come from one answer, for the period it names.

const dash = "—",
  dot = " · ";
const panel = "min-w-0 rounded-card border border-line bg-surface p-5";
const link = "font-bold text-primary underline " + FOCUS_RING;
const CARDS = [
  ["revenue", CreditCardIcon],
  ["newUsers", UserIcon],
  ["subscribedUsers", UsersIcon],
  ["payments", ChartColumnIcon],
] as const;

function useText() {
  const { dict, locale } = useI18n();
  return { t: dict.admin.revenue, admin: dict.admin, locale };
}

export function Component() {
  const { t, admin } = useText();
  const session = useSession();
  if (session.status !== "signed-in") return null;
  if (session.account.roles.includes("platform_admin") && !session.childLogin)
    return <RevenuePage key={session.account.userId} token={session.token} />;
  return (
    <>
      <PageTitle title={admin.pages.revenue} />
      <h1 className="text-[2rem] font-bold">{admin.pages.revenue}</h1>
      <Denied title={t.denied} help={t.deniedHelp} />
    </>
  );
}

function RevenuePage({ token }: { token: string }) {
  const { t, admin, locale } = useText();
  const { pathname, search: address } = useLocation();
  const navigate = useNavigate();
  const choice = readChoice(address);
  const chosen = writeChoice(choice);
  const [revision, retry] = useState(0);
  const key = revision + chosen;
  const [loaded, set] = useState<{ key: string; data: Revenue | null }>();
  // The platform's day, kept for the date fields while another period loads
  const [today, know] = useState<string>();
  // Dates that are not a period yet: one is missing, or they are wrong
  const [typed, type] = useState<Days>();

  useEffect(() => {
    let live = true;
    void getRevenue(token, readChoice(chosen)).then((result) => {
      // Only the latest period may change the page
      if (!live) return;
      set({ key, data: result.ok ? result.data : null });
      if (result.ok) know(result.data.today);
    });
    return () => {
      live = false;
    };
  }, [chosen, key, token]);
  // Back and forward show the dates of their own period
  useEffect(() => type(undefined), [address]);

  const data = loaded?.key === key ? loaded.data : undefined;
  const failed = data === null;
  const custom = "from" in choice;
  const named = custom || typed ? undefined : choice.period;
  function open(next: Choice) {
    type(undefined);
    void navigate(pathname + writeChoice(next), { preventScrollReset: true });
  }
  const days = typed ?? (custom ? choice : { from: "", to: "" });
  const problem = dayProblem(days, today);
  function enter(side: "from" | "to", value: string) {
    const next = { ...days, [side]: value };
    if (isPeriod(next) && !dayProblem(next, today)) open(next);
    else type(next);
  }

  const periodName = custom ? "" : t.periods[choice.period];
  const subtitle = data
    ? [periodName, showRange(locale, data.range)].filter(Boolean).join(dot)
    : failed
      ? custom
        ? showRange(locale, choice)
        : periodName
      : t.loading;

  return (
    <>
      <PageTitle title={admin.pages.revenue} />
      <header>
        <h1 className="text-[2rem] font-bold">{admin.pages.revenue}</h1>
        <p role="status" className="text-sm text-ink-muted">
          {subtitle}
        </p>
      </header>
      <div className="flex flex-wrap items-end gap-3 text-sm font-bold">
        {(["from", "to"] as const).map((side) => {
          const wrong =
            problem === "reversed" || problem === "long"
              ? side === "to"
              : problem === "future" && !!today && days[side] > today;
          return (
            <div key={side} className="w-full sm:w-44">
              <label>
                {t[side]}
                <input
                  type="date"
                  className={field + (wrong ? " !border-danger" : "")}
                  value={days[side]}
                  max={today}
                  aria-invalid={wrong || undefined}
                  aria-describedby={wrong ? "revenue-date-error" : undefined}
                  onChange={(e) => enter(side, e.target.value)}
                />
              </label>
            </div>
          );
        })}
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {(custom || choice.period !== "all") && (
            <button
              type="button"
              className={link + " me-2"}
              onClick={() => open({ period: "all" })}
            >
              {t.showAll}
            </button>
          )}
          {NAMED.map((period) => (
            <button
              key={period}
              type="button"
              aria-pressed={named === period}
              className={
                "rounded-full border border-ink-muted bg-surface px-5 py-3 aria-pressed:border-primary aria-pressed:bg-secondary aria-pressed:text-on-secondary " +
                FOCUS_RING
              }
              onClick={() => open({ period })}
            >
              {t.periods[period]}
            </button>
          ))}
        </div>
        {problem && (
          <p
            id="revenue-date-error"
            role="alert"
            className="flex w-full items-center gap-1 text-danger"
          >
            <CircleAlertIcon className="size-4" />
            {t[problem]}
          </p>
        )}
      </div>
      {failed && (
        <AlertBanner tone="danger" title={t.error}>
          {t.errorHelp}{" "}
          <button type="button" className={link} onClick={() => retry((v) => v + 1)}>
            {admin.audit.retry}
          </button>
        </AlertBanner>
      )}
      {data?.test && (
        <AlertBanner tone="warning" title={t.testTitle}>
          {t.testHelp}
        </AlertBanner>
      )}
      <div
        className="grid grid-cols-2 gap-4 lg:grid-cols-4"
        aria-busy={data === undefined}
        data-testid="revenue-cards"
      >
        {CARDS.map(([name, Icon]) => (
          <section key={name} className={panel + " flex flex-col gap-3"}>
            <div className="flex items-center justify-between gap-1">
              <h2 className="text-sm font-medium text-ink-muted">{t[name]}</h2>
              <span className="rounded-control bg-secondary p-2 text-primary">
                <Icon className="size-5" />
              </span>
            </div>
            {data === undefined ? (
              <Skeleton className="h-12 w-full motion-reduce:animate-none" />
            ) : (
              <>
                <strong className="text-2xl [overflow-wrap:anywhere] lg:text-3xl">
                  <bdi>
                    {!data
                      ? dash
                      : name === "revenue"
                        ? formatAmount(locale, data.values.revenue, data.currency)
                        : formatNumber(locale, data.values[name])}
                  </bdi>
                </strong>
                {data && <Trend data={data} name={name} />}
              </>
            )}
          </section>
        ))}
      </div>
      {data && <Coupons data={data} />}
      {!failed && (
        <section className={panel + " space-y-5"}>
          <div>
            <h2 className="text-lg font-bold">{t.chart}</h2>
            <p className="text-sm text-ink-muted">
              {!data ? t.loading : data.empty ? showRange(locale, data.range) : chartNote(data)}
            </p>
          </div>
          {!data ? (
            <Skeleton className="h-64 w-full motion-reduce:animate-none" />
          ) : data.empty ? (
            <Empty data={data} all={() => open({ period: "all" })} />
          ) : (
            <RevenueChart key={key} data={data} />
          )}
        </section>
      )}
      {data && !data.empty && (
        <RevenuePayments
          key={key}
          token={token}
          range={data.range}
          changed={() => retry((v) => v + 1)}
        />
      )}
      {data && <LeftOut data={data} />}
    </>
  );

  function chartNote({ grouping, currency, lastIsOpen, points }: Revenue) {
    const by = t.by[grouping].replace("{currency}", currency);
    const last = points.at(-1);
    if (!lastIsOpen || !last) return by;
    const name =
      grouping === "month"
        ? showDay(locale, last.from, { month: "long" })
        : t.weekOf.replace("{day}", showDay(locale, last.from, { day: "numeric", month: "long" }));
    return by + dot + t.inProgress.replace("{name}", name);
  }
}

/** "Up 6% on last week". Nothing when there is no sound number to compare with. */
function Trend({ data, name }: { data: Revenue; name: keyof Values }) {
  const { t, locale } = useText();
  const { comparison, values, range } = data;
  if (!comparison?.values) return null;
  const now = values[name];
  const before = comparison.values[name];
  const year = range.to.slice(0, 4);
  const when =
    comparison.label === "week"
      ? t.lastWeek
      : comparison.label === "months"
        ? showMonths(locale, comparison, year)
        : showRange(
            locale,
            comparison,
            comparison.from.slice(0, 4) !== year || comparison.to.slice(0, 4) !== year,
          );
  if (now === before)
    return <p className="text-xs text-ink-muted">{t.same.replace("{when}", when)}</p>;
  const share = growth(now, before);
  if (share === null) return null;
  const up = share > 0;
  const whole =
    Math.abs(share) < 0.005
      ? t.little
      : formatNumber(locale, Math.abs(share), {
          style: "percent",
          maximumFractionDigits: 0,
        });
  return (
    <p className={"text-xs font-bold " + (up ? "text-success" : "text-danger")}>
      <ChevronDownIcon className={"me-1 inline size-3 " + (up ? "rotate-180" : "")} />
      {(up ? t.up : t.down).replace("{share}", whole).replace("{when}", when)}
    </p>
  );
}

function Empty({ data, all }: { data: Revenue; all: () => void }) {
  const { t, locale } = useText();
  const early = data.openedOn !== null && data.range.to < data.openedOn;
  return (
    <div className="grid justify-items-center gap-4 py-8 text-center">
      <InboxIcon className="size-20 rounded-full bg-secondary p-5 text-primary" />
      <h3 className="text-xl font-bold">{data.hasRevenue ? t.empty : t.never}</h3>
      <p className="max-w-md text-sm text-ink-muted">
        {!data.hasRevenue
          ? t.neverHelp
          : early
            ? t.early.replace(
                "{day}",
                showDay(locale, data.openedOn!, {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                }),
              )
            : t.emptyHelp}
      </p>
      {/* All time would be the same empty page */}
      {data.hasRevenue && <Button onClick={all}>{t.showAll}</Button>}
    </div>
  );
}

/** What coupons took off in these dates, apart from the numbers it is not in. */
function Coupons({ data: { coupons, currency } }: { data: Revenue }) {
  const { t, locale } = useText();
  if (!coupons?.payments) return null;
  const n = (value: number) => formatNumber(locale, value);
  return (
    <section aria-labelledby="revenue-coupons" className={panel + " space-y-3"}>
      <div>
        <h2 id="revenue-coupons" className="text-lg font-bold">
          {t.coupons.title}
        </h2>
        <p className="text-sm text-ink-muted">{t.coupons.help}</p>
      </div>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4 [&_dd]:text-xl [&_dd]:font-bold [&_dt]:text-sm [&_dt]:text-ink-muted">
        {[
          [t.coupons.payments, n(coupons.payments)],
          [t.coupons.charged, formatAmount(locale, coupons.charged, currency)],
          [t.coupons.off, formatAmount(locale, coupons.off, currency)],
          [t.coupons.free, n(coupons.free)],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <bdi>{value}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Payments that are not in the numbers, so that nobody takes the total for all there is. */
function LeftOut({ data }: { data: Revenue }) {
  const { t, locale } = useText();
  if (!data.otherCurrencies.length && !data.unknownPayments) return null;
  return (
    <AlertBanner tone="info" title={t.leftOut}>
      {data.otherCurrencies.map(({ currency, payments, amount }) => (
        <span key={currency} className="block">
          {plural(locale, payments, t.other).replace(
            "{amount}",
            formatAmount(locale, amount, currency),
          )}
        </span>
      ))}
      {data.unknownPayments > 0 && (
        <span className="block">{plural(locale, data.unknownPayments, t.unknown)}</span>
      )}
    </AlertBanner>
  );
}
