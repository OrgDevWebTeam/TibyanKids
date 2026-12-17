import { AlertBanner, Button, Skeleton, buttonClasses } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router";
import { fill } from "@/features/auth/auth-rules";
import { InfoIcon, LockIcon } from "@/features/dashboard/dashboard-icons";
import { formatMoney } from "@/features/subscription/money";
import { goToPayPal } from "@/features/subscription/paypal-visit";
import { longDay, planFromSearch, planLabel, planToSearch } from "@/features/subscription/plans";
import {
  type BillingAnswer,
  type PlanChoice,
  type Quote,
  getQuote,
  makeDefault,
  startMethod,
} from "@/features/subscription/subscription-api";
import { usePurchase } from "@/features/subscription/use-purchase";
import { useI18n } from "@/i18n/locale-data";
import { CheckoutCard } from "./checkout-card";
import { useFlash } from "./flash";
import {
  ActionFailed,
  CARD_CLASS,
  Heading,
  MethodName,
  defaultMethod,
  paidWithText,
  useBilling,
  useSubscriptionHome,
} from "./parts";
import { PayPalMark } from "./paypal-mark";
import { ReceiptDialog } from "./receipt-dialog";

// Checkout (Figma "Parent Dashboard", section 12B): the way to pay beside the order, PayPal's own
// page, then the payment and how it ended. For starting a plan, paying one that is due, or starting
// again before a pause ends. A family whose plan changes in place uses the pop-up on the plans page
// instead. The design's Mastercard and Visa forms are left out: payments go through PayPal only, so
// no card number is ever typed in the app.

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
  if (subscription && subscription.status !== "past_due" && subscription.status !== "paused") {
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

/** The choice of an account that is not saved yet: PayPal asks which one. */
const NEW = "new";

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
  const [picked, setPicked] = useState(defaultMethod(billing)?.id);
  const [switching, setSwitching] = useState(false);
  const [failure, setFailure] = useState<string>();
  // The visit to PayPal that is starting; Cancel forgets it, so a late answer opens nothing
  const [going, setGoing] = useState(false);
  const visit = useRef(0);
  const search = planToSearch(choice);
  const off = billing.payments === "off";
  const due = billing.subscription?.status === "past_due";
  const method = billing.methods.find((item) => item.id === picked);

  const read = useCallback(async () => {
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
    setFailure(undefined);
    setGoing(true);
    const result = await startMethod(locale);
    if (mine !== visit.current) return;
    if (result.ok && goToPayPal(result.data.approveUrl, `${home}/review?${search}`)) return;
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

  async function pay(now: Quote) {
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
    const answer = await buy(choice, now.todayCents);
    if (!answer) return;
    // PayPal has not said yet: the subscription page follows it
    if (answer.payment?.status === "pending") onLeave();
    else onDone(answer);
    keep(answer);
  }

  const full = (
    <Heading title={r.title} intro={r.intro} back={{ to: `${home}/plans`, label: t.backToPlans }} />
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
    { label: t.history.plan, value: planLabel(t, quote.plan) },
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
      {problem === "pending" && (
        <AlertBanner tone="info" title={t.overview.pendingTitle}>
          {t.overview.pendingBody}
        </AlertBanner>
      )}
      {(failure || problem === "other") && <ActionFailed>{failure}</ActionFailed>}
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]">
        <section aria-labelledby={`${id}-with`} className={CARD_CLASS}>
          <h2 id={`${id}-with`} className={CARD_TITLE}>
            {r.payWith}
          </h2>
          <div
            role="radiogroup"
            aria-labelledby={`${id}-with`}
            aria-describedby={`${id}-renews`}
            className="flex flex-col gap-3"
          >
            {[...billing.methods, undefined].map((item) => (
              <label
                key={item?.id ?? NEW}
                className="flex min-h-[72px] cursor-pointer items-center gap-3 rounded-2xl border border-line px-4 py-3 leading-6 font-bold text-ink has-checked:border-primary has-checked:shadow-[inset_0_0_0_1px_var(--tibyan-primary)] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
              >
                <input
                  type="radio"
                  name={`${id}-method`}
                  checked={picked === (item?.id ?? NEW)}
                  onChange={() => {
                    setPicked(item?.id ?? NEW);
                    setFailure(undefined);
                  }}
                  className="size-6 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-control bg-surface checked:border-primary checked:bg-primary checked:shadow-[inset_0_0_0_4px_var(--tibyan-surface)] focus-visible:outline-none"
                />
                <span className="min-w-0 flex-1 break-words">
                  {item ? (
                    <MethodName method={item} />
                  ) : billing.methods.length > 0 ? (
                    r.newAccount
                  ) : (
                    t.paypal.title
                  )}
                </span>
                <PayPalMark />
              </label>
            ))}
          </div>
          {due && picked === NEW && (
            <p className="leading-6 font-bold text-ink rtl:leading-7">
              {fill(t.methods.addDue, { amount })}
            </p>
          )}
          <p id={`${id}-renews`} className={NOTE}>
            <InfoIcon className="mt-0.5 size-[18px] shrink-0 text-link" />
            {r.renews[quote.plan.cycle]}
          </p>
        </section>

        <section aria-labelledby={`${id}-order`} className={CARD_CLASS}>
          <h2 id={`${id}-order`} className={CARD_TITLE}>
            {r.order}
          </h2>
          <dl className="flex flex-col gap-3 rounded-2xl bg-surface-muted p-4 text-sm leading-[22px] text-ink rtl:leading-6">
            {[
              { label: t.history.plan, value: t.names[quote.plan.key] },
              { label: r.period, value: r.periods[quote.plan.cycle] },
              {
                label: r.price,
                value: `${formatMoney(locale, quote.plan.priceCents)} ${t.per[quote.plan.cycle]}`,
              },
              { label: r.nextPayment, value: longDay(locale, quote.nextPaymentAt) },
            ].map(({ label, value }) => (
              <div key={label} className="flex flex-wrap justify-between gap-x-4">
                <dt className="font-medium text-ink-muted">{label}</dt>
                <dd className="font-bold">{value}</dd>
              </div>
            ))}
            <div className="flex flex-wrap justify-between gap-x-4 border-t border-control/40 pt-3 text-base leading-6 font-bold rtl:leading-7">
              <dt>{r.today}</dt>
              <dd>{amount}</dd>
            </div>
          </dl>
          <Button
            fullWidth
            disabled={!picked || off}
            onClick={() => {
              if (picked === NEW) void approve();
              else if (problem === "changed") {
                clear();
                setQuote(undefined);
                void read();
              } else void pay(quote);
            }}
          >
            {picked === NEW
              ? t.methods.continue
              : problem
                ? t.tryAgain
                : quote.todayCents > 0
                  ? fill(r.pay, { amount })
                  : r.startTrial}
          </Button>
          <p className={NOTE}>
            <LockIcon className="mt-0.5 size-[18px] shrink-0 text-link" />
            {r.secure}
          </p>
        </section>
      </div>
    </>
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
  return (
    <>
      <Heading title={t.title} intro={t.intro} />
      <CheckoutCard
        look="done"
        title={payment ? r.successTitle : r.trialTitle}
        body={plan ? fill(r.successBody, { plan: t.names[plan.key] }) : ""}
        rows={[
          plan && { label: t.history.plan, value: planLabel(t, plan) },
          payment && { label: t.history.amount, value: formatMoney(locale, payment.amountCents) },
          subscription?.nextPaymentAt && {
            label: r.nextBilling,
            value: longDay(locale, subscription.nextPaymentAt),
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
    </>
  );
}
