import { useRef, useState } from "react";
import { type ApiError } from "@/shared/api/client";
import { type BillingAnswer, type PlanChoice, changePlan } from "@/shared/api/subscription-api";

/**
 * Why a purchase did not finish:
 * - declined: PayPal said no, nothing was taken
 * - lost: no answer came, so nobody knows yet; trying again is the same payment, not a second one
 * - changed: the amount is no longer what the page showed
 * - coupon: the coupon ended, or was used, since the page showed the amount
 * - pending: another payment is still being confirmed
 * - off: payments are not open
 */
export type PurchaseProblem =
  "declined" | "lost" | "changed" | "coupon" | "pending" | "off" | "other";

/** Why the payment did not work. */
export function problemOf(error: ApiError): PurchaseProblem {
  if (error.kind === "network" || error.kind === "server") {
    return error.code === "payments_off" ? "off" : "lost";
  }
  switch (error.code) {
    case "price_changed":
      return "changed";
    case "coupon_invalid":
    case "coupon_used":
    case "coupon_used_up":
    case "coupon_not_yours":
    case "coupon_other_plan":
      return "coupon";
    case "payment_pending":
    case "billing_busy":
      return "pending";
    default:
      return "other";
  }
}

/** One purchase: the button's press, its progress and how it ended. */
export function usePurchase() {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<PurchaseProblem>();
  // Kept after a lost answer, so the next press asks about the same payment. New for a new try.
  const requestId = useRef<string>(undefined);

  async function buy(
    plan: PlanChoice,
    todayCents: number,
    coupon?: string,
  ): Promise<BillingAnswer | undefined> {
    requestId.current ??= crypto.randomUUID();
    setBusy(true);
    setProblem(undefined);
    const result = await changePlan(plan, requestId.current, todayCents, coupon);
    setBusy(false);
    if (!result.ok) {
      const found = problemOf(result.error);
      if (found !== "lost") requestId.current = undefined;
      setProblem(found);
      return undefined;
    }
    requestId.current = undefined;
    if (result.data.payment?.status === "failed") {
      setProblem("declined");
      return undefined;
    }
    return result.data;
  }

  return { busy, problem, buy, clear: () => setProblem(undefined) };
}
