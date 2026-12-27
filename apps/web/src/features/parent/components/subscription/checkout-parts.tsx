import { Button, buttonClasses } from "@tibyan/ui";
import { useId, useState } from "react";
import { Link } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { CheckIcon } from "@/shared/components/dashboard-icons";
import { formatMoney } from "@/shared/utils/money";
import { longDay, planLabel, planName } from "@/shared/utils/plans";
import type { BillingAnswer } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { CheckoutCard } from "@/features/parent/components/subscription/checkout-card";
import { Heading, couponRows, paidWithText } from "@/features/parent/components/subscription/parts";
import { ReceiptDialog } from "@/features/parent/components/subscription/receipt-dialog";

/** Where the parent is: the plan is chosen, then paid, then done. */
export function Steps({ now }: { now: 1 | 3 }) {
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

/** The payment worked. */
export function Success({ answer }: { answer: BillingAnswer }) {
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
