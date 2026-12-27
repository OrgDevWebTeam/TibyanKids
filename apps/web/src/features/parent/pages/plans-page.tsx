import { Navigate } from "react-router";
import { fill } from "@/shared/utils/auth-rules";
import { formatMoney } from "@/shared/utils/money";
import { changesHere, isStopping, longDay, planLabel, priceParts } from "@/shared/utils/plans";
import { useI18n } from "@/shared/i18n/locale-data";
import { CARD, RAISED } from "@/shared/components/settings-look";
import {
  Heading,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";
import { PlanPicker } from "@/features/parent/components/subscription/plan-picker";

// Changing the plan (Figma "Parent Dashboard", section 12A): the plan the family has, then the plans.
// A family without one chooses on the Subscription page itself.

/** Where the family chooses a plan. */
export function Component() {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const p = t.plans;
  const { subscription } = useBilling().billing;
  const home = useSubscriptionHome();
  if (!subscription) return <Navigate to={home} replace />;

  const choosing = !isStopping(subscription) && !changesHere(subscription);
  const { plan, nextPaymentAt, nextPaymentCents } = subscription;
  const price = priceParts(locale, t, plan);
  return (
    <>
      <Heading
        title={choosing ? p.chooseTitle : p.title}
        intro={choosing ? p.chooseIntro : p.intro}
      />
      <section
        aria-labelledby="plan-now"
        className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between ${CARD} ${RAISED}`}
      >
        <div className="flex flex-col gap-1">
          <h2
            id="plan-now"
            className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6"
          >
            {t.overview.yourPlan}
          </h2>
          <p className="text-lg leading-7 font-bold text-ink">
            {[planLabel(locale, t, plan), `${price.amount} ${price.per}`].join(" · ")}
          </p>
          {nextPaymentAt && (
            <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {fill(p.nextPayment, {
                amount: formatMoney(locale, nextPaymentCents ?? plan.priceCents),
                date: longDay(locale, nextPaymentAt),
              })}
            </p>
          )}
        </div>
      </section>
      <PlanPicker />
    </>
  );
}
