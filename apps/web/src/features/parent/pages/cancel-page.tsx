import { useState } from "react";
import { Navigate } from "react-router";
import { useBilling, useSubscriptionHome } from "@/features/parent/components/subscription/parts";
import { WhatEnds, Done } from "@/features/parent/components/subscription/cancel-steps";
import { Why } from "@/features/parent/components/subscription/cancel-why";

// Cancelling (Figma "Parent Dashboard", section 12A, steps 1 to 4): what ends and when, with a
// pause or a smaller plan instead; why, which is optional; the pop-up that asks once more; and the
// confirmation. "Keep my plan" is on every step.

/** Cancels the plan, step by step. */
export function Component() {
  const home = useSubscriptionHome();
  const { subscription } = useBilling().billing;
  // The plan as it was when the parent came in: cancelling changes it, and an unpaid one ends
  const [plan] = useState(subscription);
  const [step, setStep] = useState<1 | 2 | 4>(1);

  if (!plan || (plan.status === "cancelled" && step !== 4)) {
    return <Navigate to={home} replace />;
  }
  if (step === 4) return <Done before={plan} />;
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 lg:gap-8">
      {step === 1 ? (
        <WhatEnds plan={plan} onNext={() => setStep(2)} />
      ) : (
        <Why plan={plan} onCancelled={() => setStep(4)} />
      )}
    </div>
  );
}
