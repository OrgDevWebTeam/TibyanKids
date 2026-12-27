import { useState } from "react";
import { Navigate, useSearchParams } from "react-router";
import { planFromSearch, planToSearch } from "@/shared/utils/plans";
import type { BillingAnswer } from "@/shared/api/subscription-api";
import { useBilling, useSubscriptionHome } from "@/features/parent/components/subscription/parts";
import { Checkout } from "@/features/parent/components/subscription/checkout";
import { Success } from "@/features/parent/components/subscription/checkout-parts";

// Checkout (Figma "Parent Dashboard", section 12B): the way to pay beside the order, PayPal's own
// page, then the payment and how it ended. For starting a plan, paying one that is due, or starting
// again before a pause ends. A family whose plan changes in place uses the pop-up on the plans page
// instead. A card is typed into PayPal's own fields (card-form.tsx): its number never reaches the app.

/** Reviews the chosen plan before paying. */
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
