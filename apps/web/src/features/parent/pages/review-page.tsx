import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import {
  CheckIcon,
  InfoIcon,
  LockIcon,
  ShieldCheckIcon,
} from "@/shared/components/dashboard-icons";
import { formatMoney } from "@/shared/utils/money";
import { goToPayPal } from "@/features/parent/utils/paypal-visit";
import {
  includedIn,
  longDay,
  planFromSearch,
  planLabel,
  planName,
  planToSearch,
} from "@/shared/utils/plans";
import {
  type BillingAnswer,
  type PlanChoice,
  type Quote,
  getQuote,
  makeDefault,
  startMethod,
} from "@/shared/api/subscription-api";
import { usePurchase } from "@/features/parent/hooks/use-purchase";
import { useI18n } from "@/shared/i18n/locale-data";
import { type CardFormHandle } from "@/features/parent/components/subscription/card-form";
import { CouponField } from "@/features/parent/components/subscription/coupon-field";
import { CheckoutCard } from "@/features/parent/components/subscription/checkout-card";
import { useFlash } from "@/features/parent/utils/flash";
import {
  ActionFailed,
  CARD_CLASS,
  Heading,
  MethodName,
  TEXT_LINK,
  couponRows,
  defaultMethod,
  paidWithText,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";
import { NEW_CARD, NEW_PAYPAL } from "@/features/parent/utils/new-methods";
import { PayOptions } from "@/features/parent/components/subscription/pay-options";
import { ReceiptDialog } from "@/features/parent/components/subscription/receipt-dialog";

// Checkout (Figma "Parent Dashboard", section 12B): the way to pay beside the order, PayPal's own
// page, then the payment and how it ended. For starting a plan, paying one that is due, or starting
// again before a pause ends. A family whose plan changes in place uses the pop-up on the plans page
// instead. A card is typed into PayPal's own fields (card-form.tsx): its number never reaches the app.

export function Component() {
  const [params] = useSearchParams();
  const home = useSubscriptionHome();
  const { subscription } = useBilling().billing;
  const choice = planFromSearch(params);
  const [done, setDone] = useState<BillingAnswer>();
  // Set together with the new plan, so the plan's change cannot lead to the plans page first
  const [leaving, setLeaving] = useState(false);

  if (done) return <Success answer={done} />;
  if (leaving) return <Navigate to={home} replace />;
  if (!choice) return <Navigate to={`${home}/plans`} replace />;
  if (subscription && !["past_due", "paused", "granted"].includes(subscription.status)) {
    // The plan they already have, chosen again on the landing page: there is nothing to change
    const { key, cycle } = subscription.plan;
    if (key !== "custom" && key === choice.key && cycle === choice.cycle)
      return <Navigate to={home} replace />;
    return <Navigate to={`${home}/plans?${planToSearch(choice)}`} replace />;
  }
  return (
    <Checkout
      key={planToSearch(choice)}
      choice={choice}
      onDone={setDone}
      onLeave={() => setLeaving(true)}
    />
  );
}

const CARD_TITLE = "text-xl leading-7 font-bold text-ink rtl:leading-8";
const NOTE = "flex gap-2 text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6";

type CheckoutProps = {
  choice: PlanChoice;
  onDone: (answer: BillingAnswer) => void;
  /** Goes to the subscription page, which says the rest. */
  onLeave: () => void;
};

function Checkout({ choice, onDone, onLeave }: CheckoutProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const r = t.review;
  const { billing, keep } = useBilling();
  const home = useSubscriptionHome();
  const id = useId();
  const { busy, problem, buy, clear } = usePurchase();
  const [approved] = useFlash();
  const [quote, setQuote] = useState<Quote | "failed">();
  const [picked, setPicked] = useState(
    defaultMethod(billing)?.id ?? (billing.cards ? NEW_CARD : undefined),
  );
  const card = useRef<CardFormHandle>(null);
  const [savingCard, setSavingCard] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [failure, setFailure] = useState<string>();
  // The visit to PayPal that is starting; Cancel forgets it, so a late answer opens nothing
  const [going, setGoing] = useState(false);
  const visit = useRef(0);
  const search = planToSearch(choice);
  // The coupon that is taken off the amount on the page. It comes back from PayPal in the address
  const [params] = useSearchParams();
  const [typed] = useState(params.get("coupon") ?? undefined);
  const [coupon, setCoupon] = useState<string>();
  const off = billing.payments === "off";
  const due = billing.subscription?.status === "past_due";
  const method = billing.methods.find((item) => item.id === picked);

  const read = useCallback(async () => {
    setCoupon(undefined);
    const withTyped = typed ? await getQuote(choice, typed) : undefined;
    if (withTyped?.ok) {
      setCoupon(typed);
      return setQuote(withTyped.data);
    }
    const result = await getQuote(choice);
    setQuote(result.ok ? result.data : "failed");
    // A choice is the same while its address is
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  useEffect(() => void read(), [read]);

  // The browser's Back from PayPal can show this page as it was left
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => {
      if (event.persisted) setGoing(false);
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  async function approve() {
    const mine = ++visit.current;
    const back = `${home}/review?${search}${coupon ? `&coupon=${encodeURIComponent(coupon)}` : ""}`;
    setFailure(undefined);
    setGoing(true);
    const result = await startMethod(locale);
    if (mine !== visit.current) return;
    if (result.ok && goToPayPal(result.data.approveUrl, back)) return;
    setGoing(false);
    const code = result.ok ? undefined : result.error.code;
    setFailure(
      code === "payments_off"
        ? t.methods.off
        : code === "too_many_methods"
          ? t.methods.tooMany
          : t.methods.unavailable,
    );
  }

  function stay() {
    visit.current += 1;
    window.stop();
    setGoing(false);
  }

  /** One press: PayPal saves the card, then it pays. */
  async function payWithCard(now: Quote) {
    setFailure(undefined);
    setSavingCard(true);
    const answer = await card.current?.save();
    setSavingCard(false);
    if (answer) await payWithSaved(now, answer);
  }

  /** Pays with the method that was just saved. */
  async function payWithSaved(now: Quote, answer: BillingAnswer) {
    const saved = answer.methods.find((item) => item.id === answer.methodId);
    if (!saved) return;
    // Saved: another try uses it, and never saves it twice
    setPicked(saved.id);
    if (due) {
      // The API pays what is due as soon as there is a new way to pay
      if (answer.paymentPending || answer.subscription?.status === "active") onLeave();
      else setFailure(r.failedBody);
      return keep(answer);
    }
    keep(answer);
    await pay(now, saved);
  }

  async function pay(now: Quote, method = billing.methods.find((item) => item.id === picked)) {
    if (!method) return;
    setFailure(undefined);
    if (!method.isDefault) {
      setSwitching(true);
      const result = await makeDefault(method.id);
      setSwitching(false);
      if (!result.ok) return setFailure(t.overview.actionFailed);
      // A plan that is due is paid by the account as soon as it is the default one
      const paid = due && result.data.subscription?.status === "active";
      if (paid) onLeave();
      keep(result.data);
      if (paid) return;
    }
    const answer = await buy(choice, now.todayCents, coupon);
    if (!answer) return;
    // PayPal has not said yet: the subscription page follows it
    if (answer.payment?.status === "pending") onLeave();
    else onDone(answer);
    keep(answer);
  }

  const full = (
    <>
      <Heading
        title={r.title}
        intro={r.intro}
        back={{ to: `${home}/plans`, label: t.backToPlans }}
      />
      <Steps now={1} />
    </>
  );
  if (quote === "failed") {
    return (
      <>
        {full}
        <ActionFailed>{t.overview.errorTitle}</ActionFailed>
        <Button
          className="self-start"
          onClick={() => {
            setQuote(undefined);
            void read();
          }}
        >
          {t.tryAgain}
        </Button>
      </>
    );
  }
  if (!quote) {
    return (
      <>
        {full}
        <Skeleton className="h-96 w-full rounded-card" />
      </>
    );
  }

  const amount = formatMoney(locale, quote.todayCents);
  const order = (payWith: ReactNode) => [
    { label: t.history.plan, value: planLabel(locale, t, quote.plan) },
    { label: t.history.amount, value: amount },
    { label: r.with, value: payWith },
  ];

  if (going) {
    return (
      <>
        <Heading title={r.title} />
        <CheckoutCard
          look="busy"
          title={r.goingTitle}
          body={r.goingBody}
          rows={order(t.paypal.title)}
        >
          <Button variant="secondary" onClick={stay}>
            {t.methods.cancel}
          </Button>
        </CheckoutCard>
      </>
    );
  }
  if (busy || switching) {
    return (
      <>
        <Heading title={r.title} />
        <CheckoutCard
          look="busy"
          title={r.processingTitle}
          body={r.processingBody}
          rows={order(<MethodName method={method} />)}
        />
      </>
    );
  }
  if (problem === "declined") {
    return (
      <>
        <Heading title={r.title} />
        <CheckoutCard
          look="failed"
          title={r.failedTitle}
          body={r.failedBody}
          rows={order(<MethodName method={method} />)}
        >
          <Button onClick={() => void pay(quote)}>{r.failedRetry}</Button>
          <Button variant="secondary" onClick={clear}>
            {r.another}
          </Button>
        </CheckoutCard>
      </>
    );
  }

  return (
    <>
      {full}
      {approved && !problem && !failure && (
        <AlertBanner tone="success" title={approved.title}>
          {approved.body}
        </AlertBanner>
      )}
      {off && <AlertBanner tone="info">{r.off}</AlertBanner>}
      {billing.payments === "test" && <AlertBanner tone="warning">{r.test}</AlertBanner>}
      {problem === "lost" && (
        <AlertBanner tone="warning" title={r.lostTitle}>
          {r.lostBody}
        </AlertBanner>
      )}
      {problem === "changed" && <AlertBanner tone="info">{r.priceChanged}</AlertBanner>}
      {problem === "coupon" && <AlertBanner tone="info">{r.couponGone}</AlertBanner>}
      {problem === "pending" && (
        <AlertBanner tone="info" title={t.overview.pendingTitle}>
          {t.overview.pendingBody}
        </AlertBanner>
      )}
      {(failure || problem === "other") && <ActionFailed>{failure}</ActionFailed>}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <section aria-labelledby={`${id}-with`} className={`${CARD_CLASS} lg:p-8`}>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <h2 id={`${id}-with`} className={CARD_TITLE}>
              {r.payWith}
            </h2>
            <p className="flex items-center gap-1.5 text-sm leading-[22px] font-bold text-success">
              <ShieldCheckIcon className="size-[18px] shrink-0" />
              {r.encrypted}
            </p>
          </div>
          <PayOptions
            labelledBy={`${id}-with`}
            picked={picked}
            onPick={(next) => {
              setPicked(next);
              setFailure(undefined);
            }}
            disabled={savingCard}
            card={card}
          />
          {due && picked && !method && (
            <p className="leading-6 font-bold text-ink rtl:leading-7">
              {fill(t.methods.addDue, { amount })}
            </p>
          )}
        </section>

        <section
          aria-labelledby={`${id}-order`}
          className={`${CARD_CLASS} lg:p-8 xl:sticky xl:top-24`}
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id={`${id}-order`} className={CARD_TITLE}>
              {r.order}
            </h2>
            <Link to={`${home}/plans`} className={`inline-flex items-center ${TEXT_LINK}`}>
              {r.changePlan}
            </Link>
          </div>
          <div className="flex flex-col gap-3">
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 text-lg leading-7 font-bold text-ink">
              <span>{planName(locale, t, quote.plan)}</span>
              <span>
                {[formatMoney(locale, quote.plan.priceCents), t.per[quote.plan.cycle]].join(" ")}
              </span>
            </p>
            <ul className="flex flex-col gap-2">
              {includedIn(locale, t, quote.plan).map((feature) => (
                <li
                  key={feature}
                  className="flex items-start gap-2 text-sm leading-6 font-medium text-ink-muted"
                >
                  <CheckIcon className="mt-1 size-4 shrink-0 text-success" />
                  {feature}
                </li>
              ))}
            </ul>
          </div>
          {quote.takesCoupon && (
            <CouponField
              applied={quote.coupon && fill(r.coupon.applied, { code: quote.coupon.code })}
              apply={async (code) => {
                const result = await getQuote(choice, code);
                if (!result.ok) return result.error;
                clear();
                setQuote(result.data);
                setCoupon(code);
              }}
            />
          )}
          <dl className="flex flex-col gap-3 border-t border-line pt-5 text-sm leading-[22px] text-ink rtl:leading-6">
            {[
              { label: r.period, value: r.periods[quote.plan.cycle] },
              {
                label: r.nextPayment,
                value:
                  // The next one is the whole price again, so it is said here
                  quote.coupon && quote.kind === "start"
                    ? [
                        formatMoney(locale, quote.nextPaymentCents),
                        longDay(locale, quote.nextPaymentAt),
                      ].join(" · ")
                    : longDay(locale, quote.nextPaymentAt),
              },
              ...(quote.coupon
                ? [
                    {
                      label: fill(r.couponRow, { code: quote.coupon.code }),
                      value: formatMoney(locale, -quote.coupon.offCents),
                    },
                  ]
                : []),
            ].map(({ label, value }) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-4">
                <dt className="font-medium text-ink-muted">{label}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-line pt-4 text-base leading-6 font-bold rtl:leading-7">
              <dt>{r.today}</dt>
              <dd className="text-2xl leading-8">{amount}</dd>
            </div>
          </dl>
          {quote.coupon && quote.todayCents === 0 && (
            <p className="text-sm leading-[22px] font-medium text-ink rtl:leading-6">
              {r.coveredNote}
            </p>
          )}
          <Button
            fullWidth
            loading={savingCard}
            disabled={!picked || off}
            aria-describedby={`${id}-renews`}
            onClick={() => {
              if (picked === NEW_PAYPAL) void approve();
              else if (problem === "changed" || problem === "coupon") {
                clear();
                setQuote(undefined);
                void read();
              } else if (picked === NEW_CARD) void payWithCard(quote);
              else void pay(quote);
            }}
          >
            {picked !== NEW_PAYPAL && <LockIcon className="size-5 shrink-0" />}
            {picked === NEW_PAYPAL
              ? t.methods.continue
              : problem
                ? t.tryAgain
                : quote.todayCents > 0
                  ? fill(r.pay, { amount })
                  : quote.kind === "trial"
                    ? r.startTrial
                    : r.startFree}
          </Button>
          <p id={`${id}-renews`} className={NOTE}>
            <InfoIcon className="mt-0.5 size-[18px] shrink-0 text-link" />
            {r.renews[quote.plan.cycle]}
          </p>
        </section>
      </div>
    </>
  );
}

/** Where the parent is: the plan is chosen, then paid, then done. */
function Steps({ now }: { now: 1 | 3 }) {
  const { steps } = useI18n().dict.subscription.review;
  return (
    <ol className="flex items-center gap-2 sm:gap-3">
      {[steps.plan, steps.payment, steps.done].map((name, index) => {
        const done = index < now;
        return (
          <li
            key={name}
            aria-current={index === now ? "step" : undefined}
            className={`flex items-center gap-2 text-sm leading-6 font-bold not-first:before:h-0.5 not-first:before:w-4 not-first:before:rounded-full not-first:before:bg-line sm:gap-3 sm:not-first:before:w-12 ${
              index > now ? "text-ink-muted" : "text-ink"
            }`}
          >
            <span
              aria-hidden="true"
              className={`grid size-7 shrink-0 place-items-center rounded-full text-xs ${
                done
                  ? "bg-success-tint text-success"
                  : index === now
                    ? "bg-primary text-on-primary"
                    : "border border-line bg-surface"
              }`}
            >
              {done ? <CheckIcon className="size-4" /> : index + 1}
            </span>
            {name}
          </li>
        );
      })}
    </ol>
  );
}

function Success({ answer }: { answer: BillingAnswer }) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const r = t.review;
  const id = useId();
  const [open, setOpen] = useState(false);
  const { payment, subscription } = answer;
  const plan = payment?.plan ?? subscription?.plan;
  // A coupon for all of it: a receipt, and nothing paid
  const covered = payment?.amountCents === 0;
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 lg:gap-8">
      <Heading title={r.title} />
      <Steps now={3} />
      <CheckoutCard
        look="done"
        title={
          payment && !covered
            ? r.successTitle
            : subscription?.status === "trialing"
              ? r.trialTitle
              : r.freeTitle
        }
        body={
          covered
            ? r.coveredBody
            : plan
              ? fill(r.successBody, { plan: planName(locale, t, plan) })
              : ""
        }
        rows={[
          plan && { label: t.history.plan, value: planLabel(locale, t, plan) },
          ...(payment ? couponRows(locale, t, payment) : []),
          payment && { label: t.receipts.total, value: formatMoney(locale, payment.amountCents) },
          subscription?.nextPaymentAt && {
            label: covered ? r.nextPayment : r.nextBilling,
            // After a coupon the next one is the whole price, so it is said
            value:
              covered && subscription.nextPaymentCents !== null
                ? [
                    formatMoney(locale, subscription.nextPaymentCents),
                    longDay(locale, subscription.nextPaymentAt),
                  ].join(" · ")
                : longDay(locale, subscription.nextPaymentAt),
          },
          payment?.paidWith && {
            label: t.receipts.paidWith,
            value: <bdi>{paidWithText(t, payment.paidWith)}</bdi>,
          },
          payment && {
            label: t.receipts.number,
            value: <bdi dir="ltr">{payment.receiptNumber}</bdi>,
          },
        ]}
      >
        <Link to={`/${locale}/dashboard`} className={buttonClasses()}>
          {r.toDashboard}
        </Link>
        {payment && (
          <Button variant="secondary" onClick={() => setOpen(true)}>
            {r.viewReceipt}
          </Button>
        )}
      </CheckoutCard>
      <ReceiptDialog
        id={id}
        payment={open ? (payment ?? undefined) : undefined}
        onClose={() => setOpen(false)}
      />
    </div>
  );
}
