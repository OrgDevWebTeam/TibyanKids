import { AlertBanner, Skeleton, buttonClasses } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { pageBeforePayPal } from "@/features/parent/utils/paypal-visit";
import { finishMethod, makeDefault } from "@/shared/api/subscription-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { leaveFlash } from "@/features/parent/utils/flash";
import {
  Heading,
  useBilling,
  useSubscriptionHome,
} from "@/features/parent/components/subscription/parts";

/**
 * Where PayPal sends the parent back: saves the account they approved, then opens the page they
 * left. Nothing in the address is trusted but "cancelled": the API knows which approval it started.
 */
export function Component() {
  const t = useI18n().dict.subscription;
  const { billing, keep } = useBilling();
  const home = useSubscriptionHome();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const cancelled = params.get("result") === "cancelled";
  const [failed, setFailed] = useState(false);
  const [back] = useState(() => pageBeforePayPal(home));
  // In development React runs effects twice; the approval can be used once
  const started = useRef(false);

  useEffect(() => {
    if (cancelled || started.current) return;
    started.current = true;
    const wasDue = billing.subscription?.status === "past_due";
    void (async () => {
      const result = await finishMethod();
      if (!result.ok) return setFailed(true);
      let answer = result.data;
      // Added while paying: it is the account they want to pay with
      const added = answer.methods.at(-1);
      if (added && !added.isDefault && !back.includes("/payment-methods")) {
        const chosen = await makeDefault(added.id);
        if (chosen.ok) answer = chosen.data;
      }
      keep(answer);
      const paid = wasDue && answer.subscription?.status === "active";
      leaveFlash(
        paid
          ? { title: t.methods.addedPaid }
          : back.includes("/review")
            ? { title: t.review.approvedTitle, body: t.review.approvedBody }
            : { title: t.methods.added },
      );
      // Paid: the plan is what they want to see
      void navigate(paid ? home : back, { replace: true });
    })();
  }, [cancelled, back, billing, keep, navigate, home, t]);

  return (
    <>
      <Heading title={t.paypal.title} />
      {cancelled || failed ? (
        <>
          <AlertBanner
            tone={cancelled ? "info" : "danger"}
            title={cancelled ? t.paypal.cancelledTitle : t.paypal.failedTitle}
          >
            {cancelled ? t.paypal.cancelledBody : t.paypal.failedBody}
          </AlertBanner>
          <Link to={back} replace className={`${buttonClasses()} self-start`}>
            {t.paypal.goBack}
          </Link>
        </>
      ) : (
        <>
          <p role="status" className="leading-6 font-medium text-ink-muted rtl:leading-7">
            {t.paypal.saving}
          </p>
          <Skeleton className="h-40 w-full rounded-card" />
        </>
      )}
    </>
  );
}
