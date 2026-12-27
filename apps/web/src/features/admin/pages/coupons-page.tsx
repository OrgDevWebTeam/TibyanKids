import { formatAmount } from "@/features/admin/utils/subscriptions";
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link } from "react-router";
import { AlertBanner, Button, Skeleton } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import {
  COUPON_STATES,
  COUPON_UNITS,
  emptyCoupon,
  getCoupons,
  newCode,
  readCoupon,
  type Coupon,
  type CouponDraft,
  type CouponList,
  type CouponState,
} from "@/features/admin/utils/coupons";
import { ReauthDialog } from "@/features/admin/components/reauth-dialog";
import { fill } from "@/shared/utils/auth-rules";
import {
  ChevronBackIcon,
  PlusIcon,
  SparklesIcon,
  TrashIcon,
} from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/parent-frame";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import { Amount, type NumberFields } from "@/features/admin/components/plan-editor";

// Coupons, each made and saved by itself (docs/contracts/admin-coupons.md): a code, how much it
// takes off a payment, who can use it, for how long and for how many families.

const PERCENT = "%",
  DOT = " · ";
const PANEL = "min-w-0 rounded-card border border-line bg-surface p-5 lg:p-6";
const FIELD = `h-10 min-w-0 rounded-lg border border-control bg-surface px-3 text-sm font-medium text-ink hover:border-control-hover focus:border-primary aria-[invalid=true]:border-danger ${FOCUS_RING}`;
const LOOKS: Record<CouponState, string> = {
  live: "bg-success-tint text-success",
  scheduled: "bg-info-tint text-info",
  used_up: "bg-warning-tint text-warning",
  expired: "bg-danger-tint text-danger",
  off: "bg-surface-muted text-ink-muted",
};

const joined = (items: Coupon["plans"], locale: "en" | "ar") =>
  items.map(({ name }) => name[locale]).join(locale === "ar" ? "، " : ", ");

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.admin.coupons;
  const session = useSession();
  if (session.status !== "signed-in") return null;
  return (
    <>
      <PageTitle title={t.title} />
      <header>
        <Link
          to={`/${locale}/admin/subscriptions`}
          className={"inline-flex items-center gap-1 text-sm font-bold text-primary " + FOCUS_RING}
        >
          <ChevronBackIcon className="size-4" />
          {dict.admin.pages.subscriptions}
        </Link>
        <h1 className="text-[2rem] font-bold">{t.title}</h1>
        <p className="text-sm text-ink-muted">{t.subtitle}</p>
      </header>
      <Coupons key={session.account.userId} token={session.token} />
    </>
  );
}

type Asking = {
  path: string;
  values: Record<string, unknown>;
  title: string;
  summary: ReactNode;
  risk: string;
  conflict: string;
  success: string;
};

function Coupons({ token }: { token: string }) {
  const { dict } = useI18n();
  const t = dict.admin.coupons;
  const [list, load] = useState<CouponList | null>();
  const [revision, refresh] = useState(0);
  const [draft, write] = useState<CouponDraft>();
  const [only, filter] = useState<CouponState>();
  const [asking, ask] = useState<Asking>();

  useEffect(() => {
    let live = true;
    void getCoupons(token).then((result) => {
      if (live) load(result.ok ? result.data : null);
    });
    return () => {
      live = false;
    };
  }, [token, revision]);

  if (!list)
    return list === null ? (
      <AlertBanner tone="danger">
        {t.loadError}{" "}
        <button
          type="button"
          className={"font-bold underline " + FOCUS_RING}
          onClick={() => {
            load(undefined);
            refresh((v) => v + 1);
          }}
        >
          {dict.admin.audit.retry}
        </button>
      </AlertBanner>
    ) : (
      <Skeleton className="h-96 w-full" />
    );

  const shown = only ? list.coupons.filter(({ state }) => state === only) : list.coupons;
  const states = COUPON_STATES.filter((state) => list.coupons.some((item) => item.state === state));
  const change = (coupon: Coupon, action: "turn-off" | "turn-on" | "delete") =>
    ask({
      path: `/coupons/${coupon.id}/${action}`,
      values: {},
      title: t.actions[action],
      summary: <bdi dir="ltr">{coupon.code}</bdi>,
      risk: t.risks[action],
      conflict: t.conflict,
      success: t.done[action],
    });
  return (
    <div className="space-y-6">
      {draft ? (
        <NewCoupon
          draft={draft}
          list={list}
          onChange={write}
          onClose={() => write(undefined)}
          onSave={(values, summary) =>
            ask({
              path: "/coupons",
              values,
              title: t.create,
              summary,
              risk: values.percent === 100 ? t.risks.free : t.risks.create,
              conflict: t.taken,
              success: t.done.create,
            })
          }
        />
      ) : (
        <Button type="button" onClick={() => write(emptyCoupon())}>
          <PlusIcon className="size-5" />
          {t.new}
        </Button>
      )}
      {states.length > 1 && (
        <div role="group" aria-label={t.status} className="flex flex-wrap gap-2">
          {[undefined, ...states].map((state) => (
            <button
              key={state ?? "all"}
              type="button"
              aria-pressed={only === state}
              className={`min-h-9 rounded-full border px-4 text-sm font-bold ${FOCUS_RING} ${
                only === state
                  ? "border-primary bg-primary text-on-primary"
                  : "border-line bg-surface text-ink-muted hover:text-ink"
              }`}
              onClick={() => filter(state)}
            >
              {state ? t.states[state] : t.all}
            </button>
          ))}
        </div>
      )}
      {list.coupons.length === 0 ? (
        !draft && <p className={`${PANEL} text-center text-ink-muted`}>{t.empty}</p>
      ) : (
        <ul aria-label={t.title} className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {shown.map((coupon) => (
            <Ticket
              key={coupon.id}
              coupon={coupon}
              timeZone={list.timeZone}
              onAction={(action) => change(coupon, action)}
            />
          ))}
        </ul>
      )}
      {asking && (
        <ReauthDialog
          token={token}
          operations={[{ path: asking.path, values: asking.values }]}
          title={asking.title}
          summary={asking.summary}
          risk={asking.risk}
          conflict={asking.conflict}
          success={asking.success}
          close={() => {
            ask(undefined);
            refresh((v) => v + 1);
          }}
          finish={() => {
            if (asking.path === "/coupons") write(undefined);
            filter(undefined);
            ask(undefined);
            refresh((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}

/** One coupon: what it gives, what it is now, and how much of it is used. */
function Ticket({
  coupon,
  timeZone,
  onAction,
}: {
  coupon: Coupon;
  timeZone: string;
  onAction: (action: "turn-off" | "turn-on" | "delete") => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.coupons;
  const [copied, setCopied] = useState(false);
  const {
    code,
    percent,
    plans,
    holders,
    startsAt,
    endsAt,
    duration,
    maxFamilies,
    used,
    money,
    state,
  } = coupon;
  const day = (time: number) =>
    formatDate(locale, new Date(time), {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    });
  const n = (value: number) => formatNumber(locale, value);
  const button = `min-h-9 rounded-lg px-2 text-sm font-bold hover:bg-secondary ${FOCUS_RING}`;
  return (
    <li
      aria-label={code}
      className="flex min-w-0 flex-col gap-4 rounded-card border border-line bg-surface p-5"
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-3xl leading-9 font-extrabold text-ink">
          {fill(t.off, { percent: n(percent) })}
        </p>
        <span className={`rounded-full px-3 py-1 text-xs leading-5 font-bold ${LOOKS[state]}`}>
          {t.states[state]}
        </span>
      </div>
      <button
        type="button"
        aria-label={`${t.copy}: ${code}`}
        className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border-2 border-dashed border-control bg-background px-4 hover:border-primary ${FOCUS_RING}`}
        onClick={() => {
          navigator.clipboard.writeText(code).then(
            () => setCopied(true),
            () => undefined,
          );
        }}
      >
        <bdi dir="ltr" className="truncate text-lg font-extrabold tracking-widest text-ink">
          {code}
        </bdi>
        <span role="status" className="shrink-0 text-sm font-bold text-primary">
          {copied ? t.copied : t.copy}
        </span>
      </button>
      <dl className="grid gap-2 text-sm [&_dd]:text-end [&_dd]:font-bold [&_dt]:text-ink-muted [&>div]:flex [&>div]:justify-between [&>div]:gap-4">
        <div>
          <dt>{t.holders}</dt>
          <dd>{joined(holders, locale) || t.everyone}</dd>
        </div>
        <div>
          <dt>{t.worksFor}</dt>
          <dd>{joined(plans, locale) || t.allPlans}</dd>
        </div>
        <div>
          <dt>{t.open}</dt>
          <dd>
            {endsAt
              ? [
                  duration && plural(locale, duration.count, t.units[duration.unit]),
                  // Its last day: it ends when the next one begins
                  fill(t.fromTo, {
                    from: day(Date.parse(startsAt)),
                    to: day(Date.parse(endsAt) - 1),
                  }),
                ]
                  .filter(Boolean)
                  .join(DOT)
              : fill(t.noEnd, { from: day(Date.parse(startsAt)) })}
          </dd>
        </div>
        <div>
          <dt>{t.usedBy}</dt>
          <dd>
            {maxFamilies === null
              ? fill(t.usedAny, { used: n(used) })
              : fill(t.usedOf, { used: n(used), all: n(maxFamilies) })}
          </dd>
        </div>
        {!!money?.payments && (
          <>
            <div>
              <dt>{t.charged}</dt>
              <dd>
                <bdi>{formatAmount(locale, money.charged, "USD")}</bdi>
              </dd>
            </div>
            <div>
              <dt>{t.takenOff}</dt>
              <dd>
                <bdi>{formatAmount(locale, money.off, "USD")}</bdi>
              </dd>
            </div>
          </>
        )}
        {used > 0 && !money?.payments && (
          <div>
            <dt>{t.charged}</dt>
            <dd>{t.notPaidYet}</dd>
          </div>
        )}
      </dl>
      {maxFamilies !== null && (
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-surface-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.min(100, (used / maxFamilies) * 100)}%` }}
          />
        </div>
      )}
      <div className="mt-auto flex justify-between gap-2 border-t border-line pt-3">
        {state === "off" ? (
          <button
            type="button"
            aria-label={`${t.actions["turn-on"]}: ${code}`}
            className={`${button} text-primary`}
            onClick={() => onAction("turn-on")}
          >
            {t.actions["turn-on"]}
          </button>
        ) : state === "expired" || state === "used_up" ? null : (
          <button
            type="button"
            aria-label={`${t.actions["turn-off"]}: ${code}`}
            className={`${button} text-primary`}
            onClick={() => onAction("turn-off")}
          >
            {t.actions["turn-off"]}
          </button>
        )}
        {used === 0 && (
          <button
            type="button"
            aria-label={`${t.actions.delete}: ${code}`}
            className={`${button} ms-auto inline-flex items-center gap-1.5 text-danger`}
            onClick={() => onAction("delete")}
          >
            <TrashIcon className="size-4" />
            {t.actions.delete}
          </button>
        )}
      </div>
    </li>
  );
}

type Values = ReturnType<typeof readCoupon>["values"];

function NewCoupon({
  draft,
  list,
  onChange,
  onClose,
  onSave,
}: {
  draft: CouponDraft;
  list: CouponList;
  onChange: (draft: CouponDraft) => void;
  onClose: () => void;
  onSave: (values: Values, summary: ReactNode) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.admin.coupons;
  const id = useId();
  const [tried, setTried] = useState(false);
  const { limits, plans } = list;
  const { values, wrong } = readCoupon(draft, limits);
  const editing: NumberFields = {
    wrong: Object.fromEntries(
      Object.keys(wrong).map((field) => [`coupon.${field}`, "number" as const]),
    ),
  };
  const set = (next: Partial<CouponDraft>) => onChange({ ...draft, ...next });
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: list.timeZone }).format(new Date());
  const late = !!draft.startsOn && draft.startsOn < today;
  const badCode = wrong.code && (tried || draft.code.length >= limits.code[0]);
  const namesOf = (options: CouponList["plans"], keys: string[] | null) =>
    joined(
      options.filter(({ key }) => keys?.includes(key)),
      locale,
    );
  const summary = [
    values.code,
    fill(t.off, { percent: formatNumber(locale, values.percent) }),
    `${t.holders}: ${namesOf(list.holders, draft.holders) || t.everyone}`,
    `${t.worksFor}: ${namesOf(plans, draft.plans) || t.allPlans}`,
    values.duration ? plural(locale, values.duration.count, t.units[draft.unit]) : t.forever,
    values.maxFamilies === null ? t.anyFamilies : plural(locale, values.maxFamilies, t.families),
  ].join(DOT);
  const row = (label: string, field: ReactNode, help?: string) => (
    <div className="space-y-2">
      <p className="text-sm font-bold text-ink">{label}</p>
      {field}
      {help && <p className="text-xs leading-5 text-ink-muted">{help}</p>}
    </div>
  );
  const toggle = (label: string, on: boolean, press: () => void) => (
    <button
      key={label}
      type="button"
      aria-pressed={on}
      className={`min-h-9 rounded-full border px-4 text-sm font-bold ${FOCUS_RING} ${
        on
          ? "border-primary bg-primary text-on-primary"
          : "border-control bg-surface text-ink-muted hover:text-ink"
      }`}
      onClick={press}
    >
      {label}
    </button>
  );

  /** Pills to pick from: all of them, or one and more. */
  const choice = (
    field: "holders" | "plans",
    title: string,
    all: string,
    options: CouponList["plans"],
    help: string,
    needed: string,
  ) => {
    const now = draft[field];
    const missing = tried && wrong[field];
    return (
      <fieldset
        aria-describedby={`${id}-${field}`}
        className="space-y-3 rounded-2xl border border-line bg-background p-4"
      >
        <legend className="sr-only">{title}</legend>
        <p aria-hidden="true" className="font-extrabold text-ink">
          {title}
        </p>
        <div className="flex flex-wrap gap-2">
          {toggle(all, now?.length === 0, () => set({ [field]: now?.length === 0 ? null : [] }))}
          {options.map(({ key, name }) =>
            toggle(name[locale], !!now?.includes(key), () => {
              const next = now?.includes(key)
                ? now.filter((item) => item !== key)
                : [...(now ?? []), key];
              // Without the last one nothing is chosen: that is not all of them
              set({ [field]: next.length ? next : null });
            }),
          )}
        </div>
        <p
          id={`${id}-${field}`}
          role={missing ? "alert" : undefined}
          className={`text-xs leading-5 ${missing ? "font-bold text-danger" : "text-ink-muted"}`}
        >
          {missing ? needed : help}
        </p>
      </fieldset>
    );
  };

  return (
    <form
      noValidate
      aria-labelledby={`${id}-title`}
      className={`${PANEL} space-y-6`}
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (!Object.keys(wrong).length && !late)
          onSave(values, <span className="font-medium">{summary}</span>);
      }}
    >
      <h2 id={`${id}-title`} className="text-xl font-extrabold">
        {t.new}
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {choice(
          "holders",
          t.pickHolders,
          t.everyone,
          list.holders,
          t.pickHoldersHelp,
          t.holdersNeeded,
        )}
        {choice("plans", t.pickPlans, t.allPlans, plans, t.pickPlansHelp, t.plansNeeded)}
      </div>
      {draft.holders && draft.plans && !wrong.percent && (
        <p role="status" className="font-bold text-ink">
          {fill(draft.holders.length ? t.how : t.howAll, {
            holders: namesOf(list.holders, draft.holders),
            plans: namesOf(plans, draft.plans) || t.anyPlan,
            percent: formatNumber(locale, values.percent),
          })}
        </p>
      )}
      <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
        {row(
          t.code,
          <>
            <div className="flex flex-wrap gap-2">
              <input
                aria-label={t.code}
                aria-invalid={badCode ? true : undefined}
                aria-describedby={badCode ? `${id}-code` : undefined}
                dir="ltr"
                autoComplete="off"
                maxLength={limits.code[1]}
                value={draft.code}
                className={`${FIELD} w-56 border-2 border-dashed text-center text-base! font-extrabold! tracking-widest uppercase`}
                onChange={(event) => set({ code: event.target.value.toUpperCase() })}
              />
              <Button
                type="button"
                variant="secondary"
                className="min-h-10! text-sm!"
                onClick={() => set({ code: newCode() })}
              >
                <SparklesIcon className="size-4" />
                {t.generate}
              </Button>
            </div>
            {badCode && (
              <p id={`${id}-code`} className="text-xs font-bold text-danger">
                {fill(t.codeHelp, {
                  min: formatNumber(locale, limits.code[0]),
                  max: formatNumber(locale, limits.code[1]),
                })}
              </p>
            )}
          </>,
        )}
        {row(
          t.percent,
          <Amount
            field="coupon.percent"
            label={t.percent}
            value={draft.percent}
            range={limits.percent}
            step={5}
            unit={PERCENT}
            editing={editing}
            onChange={(percent) => set({ percent: percent ?? "" })}
          />,
          draft.percent === "100" ? t.freeHelp : t.percentHelp,
        )}
        {row(
          t.duration,
          <div className="flex flex-wrap items-start gap-2">
            {draft.count !== null && (
              <>
                <Amount
                  field="coupon.duration"
                  label={t.duration}
                  value={draft.count}
                  range={limits.duration}
                  editing={editing}
                  onChange={(count) => set({ count: count ?? "" })}
                />
                <select
                  aria-label={t.unit}
                  className={`${FIELD} h-9 px-2`}
                  value={draft.unit}
                  onChange={(event) =>
                    set({
                      unit: COUPON_UNITS.find((unit) => unit === event.target.value) ?? draft.unit,
                    })
                  }
                >
                  {COUPON_UNITS.map((unit) => (
                    <option key={unit} value={unit}>
                      {t.unitNames[unit]}
                    </option>
                  ))}
                </select>
              </>
            )}
            {toggle(t.noEndButton, draft.count === null, () =>
              set({ count: draft.count === null ? "1" : null }),
            )}
          </div>,
        )}
        {row(
          t.maxFamilies,
          <Amount
            field="coupon.families"
            label={t.maxFamilies}
            value={draft.families}
            range={limits.families}
            step={10}
            first={100}
            editing={editing}
            onChange={(families) => set({ families })}
          />,
          t.onceHelp,
        )}
        {row(
          t.starts,
          <>
            <input
              type="date"
              aria-label={t.starts}
              aria-invalid={late ? true : undefined}
              min={today}
              value={draft.startsOn}
              className={FIELD}
              onChange={(event) => set({ startsOn: event.target.value })}
            />
            {late && <p className="text-xs font-bold text-danger">{t.late}</p>}
          </>,
          t.startsHelp,
        )}
      </div>
      <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-5">
        <Button type="button" variant="ghost" onClick={onClose}>
          {dict.admin.customers.cancel}
        </Button>
        <Button type="submit">{t.create}</Button>
      </div>
    </form>
  );
}
