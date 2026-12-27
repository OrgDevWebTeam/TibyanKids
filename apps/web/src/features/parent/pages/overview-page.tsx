import { AlertBanner } from "@tibyan/ui";
import { useId, useState } from "react";
import { Link } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { formatMoney } from "@/shared/utils/money";
import { longDay, planName, priceParts } from "@/shared/utils/plans";
import {
  type BillingAnswer,
  type Subscription,
  checkPayment,
  keepPlan,
  resumePlan,
} from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import {
  ActionFailed,
  CARD_CLASS,
  DANGER_LINK,
  Heading,
  type Row,
  TEXT_LINK,
  defaultMethod,
  methodText,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";
import { useFlash } from "@/features/parent/utils/flash";
import { PlanPicker } from "@/features/parent/components/subscription/plan-picker";
import {
  PaymentsTable,
  usePayments,
} from "@/features/parent/components/subscription/payments-table";
import { PlanDetails, PlanMethod } from "@/features/parent/components/subscription/overview-cards";

// Subscription (Figma "Parent Dashboard", section 12A): the plan in each of its states (active,
// trial, past due, cancelled, paused), and the last payments under it. Without a plan it is the page
// to choose one, at once (Mohammad, 19/12).

const LAST_PAYMENTS = 5;

/** The family's subscription. */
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

/** The plan, its dates and what can be done with it. */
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
        <PlanDetails
          id={id}
          plan={plan}
          status={status}
          price={price}
          wide={wide}
          busy={busy}
          run={run}
          method={method}
          methods={methods}
          home={home}
          cancelLink={cancelLink}
        />
        <PlanMethod
          id={id}
          next={next}
          amount={amount}
          subscription={subscription}
          billing={billing}
          status={status}
          keep={keep}
          rows={rows}
          method={method}
          methods={methods}
        />
      </div>
    </>
  );
}
