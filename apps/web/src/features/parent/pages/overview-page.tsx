import { AlertBanner, Button, StatusBadge, type StatusTone, buttonClasses } from "@tibyan/ui";
import { useId, useState } from "react";
import { Link } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { formatMoney } from "@/shared/utils/money";
import {
  choiceOf,
  includedIn,
  longDay,
  planName,
  planToSearch,
  priceParts,
} from "@/shared/utils/plans";
import {
  type BillingAnswer,
  type Subscription,
  addCoupon,
  checkPayment,
  keepPlan,
  removeCoupon,
  resumePlan,
} from "@/shared/api/subscription-api";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import {
  ActionFailed,
  CARD_CLASS,
  DANGER_LINK,
  Heading,
  Included,
  MethodName,
  type Row,
  Rows,
  TEXT_LINK,
  defaultMethod,
  methodText,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";
import { CouponField } from "@/features/parent/components/subscription/coupon-field";
import { MethodMark } from "@/features/parent/components/subscription/card-marks";
import { useFlash } from "@/features/parent/utils/flash";
import { PlanPicker } from "@/features/parent/components/subscription/plan-picker";
import {
  PaymentsTable,
  usePayments,
} from "@/features/parent/components/subscription/payments-table";

// Subscription (Figma "Parent Dashboard", section 12A): the plan in each of its states (active,
// trial, past due, cancelled, paused), and the last payments under it. Without a plan it is the page
// to choose one, at once (Mohammad, 19/12).

const BADGES: Record<Subscription["status"], StatusTone> = {
  active: "success",
  trialing: "info",
  past_due: "danger",
  cancelled: "neutral",
  paused: "warning",
  granted: "success",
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

  // While a payment is being confirmed there is nothing to choose, so nobody pays twice.
  const choosing = !subscription && !billing.paymentPending;
  const history = payments !== "failed" && payments?.length === 0 && !subscription;
  return (
    <>
      <Heading
        title={choosing ? t.plans.chooseTitle : t.title}
        intro={choosing ? t.plans.chooseIntro : t.intro}
      />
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
        choosing && <PlanPicker />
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
  const { billing, keep } = useBilling();
  const home = useSubscriptionHome();
  const id = useId();
  const { status, plan, pendingPlan, periodEnd, pausesAt, pausedFrom, resumesAt } = subscription;
  const method = defaultMethod(billing);
  const price = priceParts(locale, t, plan);
  const day = (iso: string) => longDay(locale, iso);
  const amount = formatMoney(locale, subscription.nextPaymentCents ?? plan.priceCents);
  // The money that moves next, said large; a cancelled plan has none
  const next =
    status === "past_due"
      ? { label: o.due, date: periodEnd }
      : subscription.nextPaymentAt && {
          label: status === "trialing" ? o.firstPayment : o.nextPayment,
          date: subscription.nextPaymentAt,
        };

  const cycle = { label: o.cycle, value: t.cycles[plan.cycle] };
  const rows: Record<Subscription["status"], Row[]> = {
    active: [cycle],
    trialing: [cycle, { label: o.trialEnds, value: day(periodEnd) }],
    past_due: [
      cycle,
      { label: o.nextTry, value: subscription.nextPaymentAt && day(subscription.nextPaymentAt) },
    ],
    cancelled: [
      { label: o.accessEnds, value: day(periodEnd) },
      { label: o.nextPayment, value: t.noneCharged },
    ],
    granted: [
      { label: o.accessEnds, value: day(periodEnd) },
      { label: o.nextPayment, value: t.noneCharged },
    ],
    paused: [
      pausedFrom && { label: o.pausedSince, value: day(pausedFrom) },
      resumesAt && { label: o.startsAgain, value: day(resumesAt) },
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
            method: method ? `⁨${methodText(t, method)}⁩` : "",
            date: day(subscription.nextPaymentAt ?? periodEnd),
          })}
        </AlertBanner>
      )}
      {status === "cancelled" && (
        <AlertBanner tone="info" title={o.cancelledTitle}>
          {fill(o.cancelledBody, { date: day(periodEnd) })}
        </AlertBanner>
      )}
      {status === "granted" && (
        <AlertBanner tone="success" title={o.grantedTitle}>
          {fill(o.grantedBody, { date: day(periodEnd) })}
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
          title={fill(o.movingTitle, {
            plan: planName(locale, t, pendingPlan),
            date: day(periodEnd),
          })}
          action={
            <button
              type="button"
              disabled={busy}
              className={TEXT_LINK}
              onClick={() => void run(keepPlan, "back")}
            >
              {fill(o.keepInstead, { plan: planName(locale, t, plan) })}
            </button>
          }
        >
          {fill(o.movingBody, { plan: planName(locale, t, plan) })}
        </AlertBanner>
      )}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <section aria-labelledby={id} className={`${CARD_CLASS} lg:p-8`}>
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div className="flex flex-col gap-1">
              <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
                {o.yourPlan}
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <h2
                  id={id}
                  className="text-[1.75rem] leading-9 font-extrabold text-ink rtl:leading-11"
                >
                  {planName(locale, t, plan)}
                </h2>
                <StatusBadge tone={BADGES[status]}>{o.badges[status]}</StatusBadge>
              </div>
            </div>
            <p className="flex items-baseline gap-1.5">
              <span className="text-[2.5rem] leading-12 font-extrabold text-ink">
                {price.amount}
              </span>
              <span className="leading-6 font-medium text-ink-muted">{price.per}</span>
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <h3 className="text-sm leading-[22px] font-bold text-ink rtl:leading-6">
              {o.included}
            </h3>
            <Included lines={includedIn(locale, t, plan)} />
          </div>
          <div className="flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:flex-wrap sm:items-center">
            {status === "cancelled" ? (
              <Button className={wide} loading={busy} onClick={() => void run(resumePlan, "back")}>
                {o.resume}
              </Button>
            ) : status === "granted" ? (
              <>
                {method ? (
                  <Button
                    className={wide}
                    loading={busy}
                    onClick={() => void run(resumePlan, "back")}
                  >
                    {fill(o.keepGranted, { price: price.amount, per: price.per })}
                  </Button>
                ) : (
                  <Link to={methods} className={`${buttonClasses()} ${wide}`}>
                    {o.addMethodFirst}
                  </Link>
                )}
                <Link to={`${home}/plans`} className={`${buttonClasses("secondary")} ${wide}`}>
                  {o.change}
                </Link>
              </>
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
                {status === "past_due" && (
                  <Link to={`${home}/plans`} className={`${buttonClasses("secondary")} ${wide}`}>
                    {o.change}
                  </Link>
                )}
                {cancelLink}
              </>
            )}
          </div>
        </section>
        <section aria-labelledby={`${id}-billing`} className={CARD_CLASS}>
          <h2 id={`${id}-billing`} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
            {o.billing}
          </h2>
          {next && (
            <div className="flex flex-col">
              <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
                {next.label}
              </p>
              <p className="text-[2rem] leading-10 font-extrabold text-ink">{amount}</p>
              <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{day(next.date)}</p>
            </div>
          )}
          {(subscription.coupon || billing.takesCoupon) && (
            <div className="flex flex-col gap-2">
              {!subscription.coupon && (
                <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
                  {status === "cancelled" ? o.couponCancelled : o.couponHelp}
                </p>
              )}
              <CouponField
                applied={
                  subscription.coupon &&
                  fill(status === "cancelled" ? o.couponWaiting : o.couponNext, {
                    code: subscription.coupon.code,
                    percent: formatNumber(locale, subscription.coupon.percent),
                  })
                }
                apply={async (code) => {
                  const result = await (code ? addCoupon(code) : removeCoupon());
                  if (!result.ok) return result.error;
                  keep(result.data);
                }}
              />
            </div>
          )}
          <Rows rows={rows[status]} />
          <div className="flex flex-col gap-3 border-t border-line pt-5">
            <h3 className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {o.method}
            </h3>
            <p className="flex min-w-0 items-center gap-3 leading-6 font-bold break-words text-ink">
              {method && <MethodMark method={method} />}
              <span className="min-w-0">
                <MethodName method={method} />
              </span>
            </p>
            {status !== "past_due" && (
              <Link to={methods} className={buttonClasses("secondary", "md", true)}>
                {o.updateMethod}
              </Link>
            )}
          </div>
        </section>
      </div>
    </>
  );
}
