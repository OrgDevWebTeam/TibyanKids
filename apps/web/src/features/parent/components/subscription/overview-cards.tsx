import type { ReactNode } from "react";
import {
  type Plan,
  type PaymentMethod,
  type Billing,
  type BillingAnswer,
  type Subscription,
  addCoupon,
  removeCoupon,
  resumePlan,
} from "@/shared/api/subscription-api";
import { Button, StatusBadge, type StatusTone, buttonClasses } from "@tibyan/ui";
import { Link } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { choiceOf, includedIn, longDay, planName, planToSearch } from "@/shared/utils/plans";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import {
  CARD_CLASS,
  Included,
  MethodName,
  type Row,
  Rows,
} from "@/features/parent/components/subscription/parts";
import { CouponField } from "@/features/parent/components/subscription/coupon-field";
import { MethodMark } from "@/features/parent/components/subscription/card-marks";

const BADGES: Record<Subscription["status"], StatusTone> = {
  active: "success",
  trialing: "info",
  past_due: "danger",
  cancelled: "neutral",
  paused: "warning",
  granted: "success",
};

type PlanDetailsProps = {
  id: string;
  plan: Plan;
  status: "active" | "paused" | "trialing" | "past_due" | "cancelled" | "granted";
  price: { amount: string; per: string };
  wide: string;
  busy: boolean;
  run: (action: () => Promise<ApiResult<BillingAnswer>>, done?: "back") => Promise<void>;
  method: PaymentMethod | undefined;
  methods: string;
  home: string;
  cancelLink: ReactNode;
};

/** The plan, its price and its dates. */
export function PlanDetails({
  id,
  plan,
  status,
  price,
  wide,
  busy,
  run,
  method,
  methods,
  home,
  cancelLink,
}: PlanDetailsProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const o = t.overview;
  return (
    <section aria-labelledby={id} className={`${CARD_CLASS} lg:p-8`}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {o.yourPlan}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <h2 id={id} className="text-[1.75rem] leading-9 font-extrabold text-ink rtl:leading-11">
              {planName(locale, t, plan)}
            </h2>
            <StatusBadge tone={BADGES[status]}>{o.badges[status]}</StatusBadge>
          </div>
        </div>
        <p className="flex items-baseline gap-1.5">
          <span className="text-[2.5rem] leading-12 font-extrabold text-ink">{price.amount}</span>
          <span className="leading-6 font-medium text-ink-muted">{price.per}</span>
        </p>
      </div>
      <div className="flex flex-col gap-3">
        <h3 className="text-sm leading-[22px] font-bold text-ink rtl:leading-6">{o.included}</h3>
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
              <Button className={wide} loading={busy} onClick={() => void run(resumePlan, "back")}>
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
  );
}

type PlanMethodProps = {
  id: string;
  next: "" | { label: string; date: string } | null;
  amount: string;
  subscription: Subscription;
  billing: Billing;
  status: "active" | "paused" | "trialing" | "past_due" | "cancelled" | "granted";
  keep: (billing: Billing) => void;
  rows: Record<"active" | "paused" | "trialing" | "past_due" | "cancelled" | "granted", Row[]>;
  method: PaymentMethod | undefined;
  methods: string;
};

/** The way to pay. */
export function PlanMethod({
  id,
  next,
  amount,
  subscription,
  billing,
  status,
  keep,
  rows,
  method,
  methods,
}: PlanMethodProps) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const o = t.overview;
  const day = (iso: string) => longDay(locale, iso);
  return (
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
  );
}
