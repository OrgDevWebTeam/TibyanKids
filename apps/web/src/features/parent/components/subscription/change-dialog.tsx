import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { useCallback, useEffect, useId, useState } from "react";
import { Link, useNavigate } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { CircleCheckIcon, InfoIcon } from "@/shared/components/dashboard-icons";
import { formatMoney } from "@/shared/utils/money";
import {
  longDay,
  losses,
  planFeatures,
  planLabel,
  planName,
  planToSearch,
} from "@/shared/utils/plans";
import {
  type BillingAnswer,
  type Plan,
  type PlanChoice,
  type Quote,
  getQuote,
  keepPlan,
} from "@/shared/api/subscription-api";
import { usePurchase } from "@/features/parent/hooks/use-purchase";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CouponField } from "./coupon-field";
import { DashboardDialog } from "@/shared/components/dashboard-dialog";
import {
  couponRows,
  ActionFailed,
  DIALOG_TITLE,
  DIALOG_WIDTH,
  DialogButtons,
  MethodName,
  Rows,
  defaultMethod,
  useBilling,
  useSubscriptionHome,
} from "./parts";

// Changing the plan (Figma "Parent Dashboard", section 12A: Upgrade, Yearly and Downgrade pop-ups,
// with their failed and done states). What is paid today and from when the new plan starts come
// from the API's quote, and the payment uses the same numbers.

type Props = { choice: PlanChoice; onClose: () => void };

/** Changes to another plan, after its price is shown. */
export function ChangeDialog({ choice, onClose }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const c = t.change;
  const { billing, catalog, keep, kids } = useBilling();
  const home = useSubscriptionHome();
  const navigate = useNavigate();
  const id = useId();
  const purchase = usePurchase();
  const [quote, setQuote] = useState<Quote | "failed">();
  const [done, setDone] = useState<BillingAnswer>();
  const [coupon, setCoupon] = useState<string>();
  const [keeping, setKeeping] = useState(false);
  // The plan before the change: the API's answer already has the new one
  const [before] = useState(billing.subscription?.plan);
  const key = planToSearch(choice);

  const read = useCallback(async () => {
    setCoupon(undefined);
    const result = await getQuote(choice);
    setQuote(result.ok ? result.data : "failed");
    // A choice is the same while its address is
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => void read(), [read]);

  if (!before) return null;
  const day = (iso: string) => longDay(locale, iso);
  const money = (cents: number) => formatMoney(locale, cents);
  const oldName = planName(locale, t, before);

  const askedName = planName(
    locale,
    t,
    catalog.plans.find((offer) => offer.key === choice.key) ?? { key: choice.key },
  );

  async function confirm(now: Quote) {
    const answer = await purchase.buy(choice, now.todayCents, coupon);
    if (!answer) return;
    keep(answer);
    if (answer.payment?.status === "pending") return navigate(home);
    setDone(answer);
  }

  async function stay() {
    setKeeping(true);
    const result = await keepPlan();
    setKeeping(false);
    if (result.ok) keep(result.data);
    onClose();
  }

  let content;
  if (done?.subscription && quote && quote !== "failed") {
    const { subscription } = done;
    const later = subscription.pendingPlan;
    content = (
      <>
        <span
          aria-hidden="true"
          className="grid size-14 place-items-center rounded-full bg-success-tint text-success"
        >
          <CircleCheckIcon className="size-7" />
        </span>
        <div role="status" className="flex flex-col gap-1">
          <h2 id={id} className={DIALOG_TITLE}>
            {later
              ? fill(t.overview.movingTitle, {
                  plan: planName(locale, t, later),
                  date: day(subscription.periodEnd),
                })
              : fill(c.doneTitle, { plan: planName(locale, t, subscription.plan) })}
          </h2>
          <p className="leading-6 font-medium text-ink-muted rtl:leading-7">
            {later ? fill(t.overview.movingBody, { plan: oldName }) : c.doneBody}
          </p>
        </div>
        <Rows
          rows={[
            ...(done.payment ? couponRows(locale, t, done.payment) : []),
            done.payment && { label: c.paidToday, value: money(done.payment.amountCents) },
            {
              label: c.nextPayment,
              value: fill(t.amountOn, {
                amount: money(quote.nextPaymentCents),
                date: day(quote.nextPaymentAt),
              }),
            },
          ]}
        />
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link to={home} className={buttonClasses()}>
            {t.review.goToPlan}
          </Link>
          {later && (
            <Button variant="ghost" loading={keeping} onClick={() => void stay()}>
              {fill(t.overview.keepInstead, { plan: oldName })}
            </Button>
          )}
        </div>
      </>
    );
  } else if (quote === "failed") {
    content = (
      <>
        <h2 id={id} className={DIALOG_TITLE}>
          {fill(c.downTitle, { plan: askedName })}
        </h2>
        <ActionFailed />
        <DialogButtons
          confirm={t.tryAgain}
          onConfirm={() => {
            setQuote(undefined);
            void read();
          }}
          cancel={t.close}
          onCancel={onClose}
        />
      </>
    );
  } else if (!quote) {
    content = (
      <>
        <h2 id={id} className={DIALOG_TITLE}>
          {fill(c.downTitle, { plan: askedName })}
        </h2>
        <Skeleton className="h-48 w-full rounded-2xl" />
      </>
    );
  } else {
    const { plan } = quote;
    const name = planName(locale, t, plan);
    const sameKey = plan.key === before.key;
    const bigger = plan.monthlyCents > before.monthlyCents;
    const onlyCycle = sameKey && plan.monthlyCents === before.monthlyCents;
    const difference = money(Math.abs(plan.monthlyCents - before.monthlyCents));
    const lost = quote.kind === "scheduled" ? losses(locale, t, before, plan, kids.length) : [];
    const { problem } = purchase;

    const title = onlyCycle ? c.cycleTitle[plan.cycle] : bigger ? c.upgradeTitle : c.downTitle;
    // Inside a sentence, so without their capital letters
    const features = planFeatures(locale, t, plan).map(
      (feature) => feature.charAt(0).toLowerCase() + feature.slice(1),
    );
    const body = onlyCycle
      ? plan.cycle === "yearly"
        ? fill(c.yearlyBody, {
            saved: formatMoney(locale, plan.monthlyCents * 12 - plan.priceCents, false),
          })
        : c.sameBody
      : bigger
        ? fill(c.upgradeBody, {
            features: new Intl.ListFormat(locale, { type: "conjunction" }).format(features),
          })
        : undefined;
    const confirmText =
      problem === "declined" || problem === "lost" || problem === "coupon"
        ? t.tryAgain
        : quote.todayCents > 0
          ? fill(onlyCycle ? c.switchPay : c.upgradePay, { amount: money(quote.todayCents) })
          : quote.kind === "scheduled"
            ? fill(c.moveTo, { plan: planNameFor(plan) })
            : fill(c.switch, { plan: planNameFor(plan) });
    const stayText = onlyCycle ? c.stay[before.cycle] : fill(c.keep, { plan: oldName });

    content = (
      <>
        <div className="flex flex-col gap-1">
          <h2 id={id} className={DIALOG_TITLE}>
            {fill(title, { plan: name })}
          </h2>
          {body && <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{body}</p>}
        </div>
        {problem === "declined" && (
          <AlertBanner
            tone="danger"
            title={t.review.failedTitle}
            action={<Link to={`${home}/payment-methods`}>{t.review.another}</Link>}
          >
            {fill(c.failed, { plan: oldName })}
          </AlertBanner>
        )}
        {problem === "lost" && (
          <AlertBanner tone="warning" title={t.review.lostTitle}>
            {t.review.lostBody}
          </AlertBanner>
        )}
        {problem === "changed" && <AlertBanner tone="info">{t.review.priceChanged}</AlertBanner>}
        {problem === "coupon" && <AlertBanner tone="info">{t.review.couponGone}</AlertBanner>}
        {problem === "pending" && (
          <AlertBanner tone="info" title={t.overview.pendingTitle}>
            {t.overview.pendingBody}
          </AlertBanner>
        )}
        {problem === "off" && <AlertBanner tone="info">{t.review.off}</AlertBanner>}
        {problem === "other" && <ActionFailed />}
        <Rows
          rows={[
            onlyCycle
              ? {
                  label: c.newPrice,
                  value: `${money(plan.priceCents)} ${t.per[plan.cycle]}`,
                }
              : { label: c.newPlan, value: planLabel(locale, t, plan) },
            !onlyCycle &&
              plan.monthlyCents !== before.monthlyCents && {
                label: c.priceChange,
                value: fill(bigger ? c.moreMonthly : c.lessMonthly, { amount: difference }),
              },
            quote.creditCents > 0 && {
              label: c.unused,
              value: plural(locale, quote.unusedDays, c.unusedValue).replace("{amount}", () =>
                money(quote.creditCents),
              ),
            },
            {
              label: c.starts,
              value:
                quote.kind === "scheduled"
                  ? fill(c.startsLater, { date: day(quote.startsAt), plan: oldName })
                  : fill(c.today, { date: day(quote.startsAt) }),
            },
            quote.coupon && {
              label: fill(t.review.couponRow, { code: quote.coupon.code }),
              value: money(-quote.coupon.offCents),
            },
            {
              label: c.payToday,
              value:
                quote.todayCents === 0
                  ? t.nothing
                  : quote.kind === "upgrade"
                    ? fill(plural(locale, quote.unusedDays, c.payTodayDays), {
                        amount: money(quote.todayCents),
                        date: day(quote.nextPaymentAt),
                      })
                    : money(quote.todayCents),
            },
            {
              label: c.nextPayment,
              value: fill(t.amountOn, {
                amount: money(quote.nextPaymentCents),
                date: day(quote.nextPaymentAt),
              }),
            },
            quote.todayCents > 0 && {
              label: c.paidWith,
              value: <MethodName method={defaultMethod(billing)} />,
            },
          ]}
        />
        {quote.takesCoupon && (
          <CouponField
            applied={quote.coupon && fill(t.review.coupon.applied, { code: quote.coupon.code })}
            apply={async (code) => {
              const result = await getQuote(choice, code);
              if (!result.ok) return result.error;
              purchase.clear();
              setQuote(result.data);
              setCoupon(code);
            }}
          />
        )}
        {lost.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="leading-6 font-bold text-ink">{fill(c.loseTitle, { plan: name })}</h3>
            <ul className="flex flex-col gap-2">
              {lost.map((line) => (
                <li
                  key={line}
                  className="flex gap-2 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6"
                >
                  <InfoIcon className="mt-0.5 size-5 shrink-0 text-primary" />
                  {line}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p role="status" className="sr-only">
          {purchase.busy ? t.review.processing : ""}
        </p>
        <DialogButtons
          confirm={confirmText}
          onConfirm={() => {
            if (problem === "changed" || problem === "coupon") {
              purchase.clear();
              setQuote(undefined);
              void read();
            } else void confirm(quote);
          }}
          cancel={stayText}
          onCancel={onClose}
          busy={purchase.busy}
        />
      </>
    );
  }

  function planNameFor(plan: Plan) {
    return planName(locale, t, plan);
  }

  return (
    <DashboardDialog
      open
      labelledBy={id}
      width={DIALOG_WIDTH}
      onEscape={purchase.busy || keeping ? undefined : onClose}
    >
      {content}
    </DashboardDialog>
  );
}
