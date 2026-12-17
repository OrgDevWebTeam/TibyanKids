import { AlertBanner, Button, StatusBadge, type StatusTone, buttonClasses } from "@tibyan/ui";
import { useId, useState } from "react";
import { Link } from "react-router";
import planetUrl from "@/assets/dashboard/planet-violet.webp";
import { fill } from "@/features/auth/auth-rules";
import { formatMoney } from "@/features/subscription/money";
import { choiceOf, longDay, planToSearch, priceParts } from "@/features/subscription/plans";
import {
  type BillingAnswer,
  type Subscription,
  checkPayment,
  keepPlan,
  resumePlan,
} from "@/features/subscription/subscription-api";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import {
  ActionFailed,
  CARD_CLASS,
  DANGER_LINK,
  Heading,
  MethodName,
  type Row,
  Rows,
  TEXT_LINK,
  defaultMethod,
  useBilling,
  useSubscriptionHome,
} from "./parts";
import { useFlash } from "./flash";
import { PaymentsTable, usePayments } from "./payments-table";

// Subscription (Figma "Parent Dashboard", section 12A): the plan in each of its states (active,
// trial, past due, cancelled, paused, none), and the last payments under it.

const BADGES: Record<Subscription["status"], StatusTone> = {
  active: "success",
  trialing: "info",
  past_due: "danger",
  cancelled: "neutral",
  paused: "warning",
};
const LAST_PAYMENTS = 5;

export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const o = t.overview;
  const { billing, keep } = useBilling();
  const home = useSubscriptionHome();
  const historyId = useId();
  const { payments, reload } = usePayments();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const { subscription } = billing;

  const [flash, setFlash] = useFlash();

  async function run(action: () => Promise<ApiResult<BillingAnswer>>, done?: "back") {
    setBusy(true);
    setFailed(false);
    const result = await action();
    setBusy(false);
    if (!result.ok) return setFailed(true);
    keep(result.data);
    const next = result.data.subscription;
    setFlash(
      done === "back" && next?.nextPaymentAt
        ? {
            title: o.backTitle,
            body: fill(o.backBody, {
              amount: formatMoney(locale, next.nextPaymentCents ?? 0),
              date: longDay(locale, next.nextPaymentAt),
            }),
          }
        : undefined,
    );
    void reload();
  }

  const history = payments !== "failed" && payments?.length === 0 && !subscription;
  return (
    <>
      <Heading title={t.title} intro={t.intro} />
      {flash && (
        <AlertBanner tone="success" title={flash.title}>
          {flash.body}
        </AlertBanner>
      )}
      {failed && <ActionFailed />}
      {billing.paymentPending && (
        <AlertBanner
          tone="info"
          title={o.pendingTitle}
          action={
            <button
              type="button"
              disabled={busy}
              className={TEXT_LINK}
              onClick={() => void run(checkPayment)}
            >
              {o.checkAgain}
            </button>
          }
        >
          {o.pendingBody}
        </AlertBanner>
      )}
      {subscription ? (
        <PlanCard subscription={subscription} busy={busy} run={run} />
      ) : (
        !billing.paymentPending && (
          <section className={`${CARD_CLASS} items-center py-12 text-center`}>
            <img src={planetUrl} alt="" width={120} height={120} className="size-30" />
            <div className="flex max-w-md flex-col gap-2">
              <h2 className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
                {o.noPlanTitle}
              </h2>
              <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{o.noPlanBody}</p>
            </div>
            <Link to={`${home}/plans`} className={buttonClasses()}>
              {o.choose}
            </Link>
          </section>
        )
      )}
      {!history && (
        <section aria-labelledby={historyId} className={CARD_CLASS}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <div className="flex flex-col gap-1">
              <h2 id={historyId} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
                {t.history.title}
              </h2>
              <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
                {t.history.intro}
              </p>
            </div>
            {Array.isArray(payments) && payments.length > 0 && (
              <Link to={`${home}/receipts`} className={`inline-flex items-center ${TEXT_LINK}`}>
                {t.history.all}
              </Link>
            )}
          </div>
          <PaymentsTable
            payments={payments}
            reload={reload}
            limit={LAST_PAYMENTS}
            empty={
              subscription?.trial
                ? fill(t.history.emptyTrial, { date: longDay(locale, subscription.periodEnd) })
                : t.history.empty
            }
          />
        </section>
      )}
    </>
  );
}

type PlanCardProps = {
  subscription: Subscription;
  busy: boolean;
  run: (action: () => Promise<ApiResult<BillingAnswer>>, done?: "back") => Promise<void>;
};

function PlanCard({ subscription, busy, run }: PlanCardProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const o = t.overview;
  const { billing } = useBilling();
  const home = useSubscriptionHome();
  const id = useId();
  const { status, plan, pendingPlan, periodEnd, pausesAt, pausedFrom, resumesAt } = subscription;
  const method = defaultMethod(billing);
  const price = priceParts(locale, t, plan);
  const day = (iso: string) => longDay(locale, iso);
  const amount = formatMoney(locale, subscription.nextPaymentCents ?? plan.priceCents);
  const nextPayment =
    subscription.nextPaymentAt &&
    fill(t.amountOn, { amount, date: day(subscription.nextPaymentAt) });

  const cycle = { label: o.cycle, value: t.cycles[plan.cycle] };
  const paidWith = { label: o.method, value: <MethodName method={method} /> };
  const rows: Record<Subscription["status"], Row[]> = {
    active: [
      cycle,
      pausesAt || pendingPlan
        ? { label: o.nextPayment, value: nextPayment }
        : { label: o.nextDate, value: day(periodEnd) },
      paidWith,
    ],
    trialing: [
      cycle,
      { label: o.trialEnds, value: day(periodEnd) },
      { label: o.firstPayment, value: nextPayment },
      paidWith,
    ],
    past_due: [
      cycle,
      { label: o.due, value: fill(o.dueValue, { amount, date: day(periodEnd) }) },
      { label: o.nextTry, value: subscription.nextPaymentAt && day(subscription.nextPaymentAt) },
      paidWith,
    ],
    cancelled: [
      { label: o.accessEnds, value: day(periodEnd) },
      { label: o.nextPayment, value: t.noneCharged },
      paidWith,
    ],
    paused: [
      pausedFrom && { label: o.pausedSince, value: day(pausedFrom) },
      resumesAt && { label: o.startsAgain, value: day(resumesAt) },
      { label: o.nextPayment, value: nextPayment },
      paidWith,
    ],
  };

  const methods = `${home}/payment-methods`;
  const wide = "w-full sm:w-auto";
  const cancelLink = (
    <Link to={`${home}/cancel`} className={`inline-flex items-center ${DANGER_LINK}`}>
      {o.cancel}
    </Link>
  );

  return (
    <>
      {status === "past_due" && (
        <AlertBanner
          tone="danger"
          title={o.failedTitle}
          action={<Link to={methods}>{o.updateMethod}</Link>}
        >
          {fill(method ? o.failedBody : o.failedNoMethod, {
            amount,
            method: method ? t.paypalNamed.replace("{account}", () => `⁨${method.label}⁩`) : "",
            date: day(subscription.nextPaymentAt ?? periodEnd),
          })}
        </AlertBanner>
      )}
      {status === "cancelled" && (
        <AlertBanner tone="info" title={o.cancelledTitle}>
          {fill(o.cancelledBody, { date: day(periodEnd) })}
        </AlertBanner>
      )}
      {pausesAt && resumesAt && (
        <AlertBanner
          tone="success"
          title={fill(o.pausingTitle, { date: day(pausesAt) })}
          action={
            <button
              type="button"
              disabled={busy}
              className={TEXT_LINK}
              onClick={() => void run(resumePlan, "back")}
            >
              {o.keepActive}
            </button>
          }
        >
          {fill(o.pausingBody, { date: day(resumesAt) })}
        </AlertBanner>
      )}
      {pendingPlan && (
        <AlertBanner
          tone="info"
          title={fill(o.movingTitle, { plan: t.names[pendingPlan.key], date: day(periodEnd) })}
          action={
            <button
              type="button"
              disabled={busy}
              className={TEXT_LINK}
              onClick={() => void run(keepPlan, "back")}
            >
              {fill(o.keepInstead, { plan: t.names[plan.key] })}
            </button>
          }
        >
          {fill(o.movingBody, { plan: t.names[plan.key] })}
        </AlertBanner>
      )}
      <section aria-labelledby={id} className={CARD_CLASS}>
        <div className="flex flex-col gap-1">
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {o.yourPlan}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <h2 id={id} className="text-2xl leading-8 font-bold text-ink rtl:leading-9">
              {t.names[plan.key]}
            </h2>
            <StatusBadge tone={BADGES[status]}>{o.badges[status]}</StatusBadge>
          </div>
          <p className="flex items-baseline gap-1.5">
            <span className="text-[2rem] leading-10 font-bold text-ink">{price.amount}</span>
            <span className="leading-6 font-medium text-ink-muted">{price.per}</span>
          </p>
        </div>
        <Rows rows={rows[status]} />
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          {status === "cancelled" ? (
            <Button className={wide} loading={busy} onClick={() => void run(resumePlan, "back")}>
              {o.resume}
            </Button>
          ) : status === "paused" ? (
            <>
              {/* Starting again now is paid now, so the parent sees the amount first. */}
              <Link
                to={`${home}/review?${planToSearch(choiceOf(plan))}`}
                className={`${buttonClasses()} ${wide}`}
              >
                {o.resumeNow}
              </Link>
              {cancelLink}
            </>
          ) : (
            <>
              <Link
                to={status === "past_due" ? methods : `${home}/plans`}
                className={`${buttonClasses()} ${wide}`}
              >
                {status === "past_due" ? o.updateMethod : o.change}
              </Link>
              <Link
                to={status === "past_due" ? `${home}/plans` : methods}
                className={`${buttonClasses("secondary")} ${wide}`}
              >
                {status === "past_due" ? o.change : o.updateMethod}
              </Link>
              {cancelLink}
            </>
          )}
        </div>
      </section>
    </>
  );
}
