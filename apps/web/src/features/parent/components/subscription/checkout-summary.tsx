import type { PaymentMethod } from "@/shared/api/subscription-api";
import type { Dispatch, SetStateAction, RefObject } from "react";
import { fill } from "@/shared/utils/auth-rules";
import { ShieldCheckIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import type { CardFormHandle } from "@/features/parent/components/subscription/card-form";
import { CARD_CLASS } from "@/features/parent/components/subscription/parts";
import { PayOptions } from "@/features/parent/components/subscription/pay-options";

type CheckoutMethodsProps = {
  id: string;
  picked: string | undefined;
  setPicked: Dispatch<SetStateAction<string | undefined>>;
  setFailure: Dispatch<SetStateAction<string | undefined>>;
  savingCard: boolean;
  card: RefObject<CardFormHandle | null>;
  due: boolean;
  method: PaymentMethod | undefined;
  amount: string;
};

/** The way to pay. */
export function CheckoutMethods({
  id,
  picked,
  setPicked,
  setFailure,
  savingCard,
  card,
  due,
  method,
  amount,
}: CheckoutMethodsProps) {
  const { dict } = useI18n();
  const t = dict.subscription;
  const r = t.review;
  return (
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
  );
}

export const CARD_TITLE = "text-xl leading-7 font-bold text-ink rtl:leading-8";
