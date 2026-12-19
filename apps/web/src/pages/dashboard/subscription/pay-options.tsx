import { type ReactNode, type Ref, useId } from "react";
import { fill } from "@/features/auth/auth-rules";
import { cardEnds, isExpired } from "@/features/subscription/card-fields";
import { useI18n } from "@/i18n/locale-data";
import { CardForm, type CardFormHandle } from "./card-form";
import { CardMarks, MethodMark, WalletMark } from "./card-marks";
import { NEW_CARD, NEW_PAYPAL } from "./new-methods";
import { MethodName, useBilling } from "./parts";
import { PayPalMark } from "./paypal-mark";

// The ways to pay, one under the other: the saved ones, a card, the wallets, and PayPal. The chosen one opens
// under its own row. Shared by the checkout and by Payment methods.

type Props = {
  labelledBy: string;
  /** A saved method's id, or a new card or PayPal account. */
  picked: string | undefined;
  onPick: (picked: string) => void;
  /** Without the saved ones, where a new one is added. */
  onlyNew?: boolean;
  disabled?: boolean;
  card: Ref<CardFormHandle>;
};

export function PayOptions({ labelledBy, picked, onPick, onlyNew, disabled, card }: Props) {
  const t = useI18n().dict.subscription;
  const { billing } = useBilling();
  const saved = onlyNew ? [] : billing.methods;
  const has = (provider: string) => saved.some((method) => method.provider === provider);
  const option = (value: string) => ({
    checked: picked === value,
    disabled,
    onPick: () => onPick(value),
  });

  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className="flex flex-col gap-3">
      {saved.map((method) => (
        <Option
          key={method.id}
          {...option(method.id)}
          label={<MethodName method={method} />}
          note={
            method.expiry &&
            (isExpired(method.expiry)
              ? t.card.expired
              : fill(t.card.ends, { date: cardEnds(method.expiry) }))
          }
          marks={<MethodMark method={method} />}
        />
      ))}
      {billing.cards && (
        <Option
          {...option(NEW_CARD)}
          label={has("card") ? t.card.another : t.card.title}
          marks={<CardMarks />}
        >
          <CardForm ref={card} />
        </Option>
      )}
      {billing.wallets.map((wallet) => (
        <Option
          key={wallet}
          {...option(wallet)}
          label={t.wallets.names[wallet]}
          marks={<WalletMark wallet={wallet} />}
        >
          <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
            {fill(t.wallets.body, { wallet: t.wallets.names[wallet] })}
          </p>
        </Option>
      ))}
      <Option
        {...option(NEW_PAYPAL)}
        label={has("paypal") ? t.review.newAccount : t.paypal.title}
        marks={<PayPalMark />}
      >
        <p className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
          {t.methods.addBody}
        </p>
      </Option>
    </div>
  );
}

type OptionProps = {
  checked: boolean;
  disabled?: boolean;
  onPick: () => void;
  label: ReactNode;
  note?: ReactNode;
  marks: ReactNode;
  /** What opens under it when it is chosen. */
  children?: ReactNode;
};

function Option({ checked, disabled, onPick, label, note, marks, children }: OptionProps) {
  const id = useId();
  return (
    <div
      className={`rounded-2xl border bg-surface ${
        checked
          ? "border-primary shadow-[inset_0_0_0_1px_var(--tibyan-primary)]"
          : "border-line hover:border-control-hover"
      }`}
    >
      <label
        htmlFor={id}
        className="flex min-h-[72px] cursor-pointer flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl px-4 py-3 leading-6 font-bold text-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus"
      >
        <input
          id={id}
          type="radio"
          name="pay-with"
          checked={checked}
          disabled={disabled}
          onChange={onPick}
          className="size-6 shrink-0 cursor-pointer appearance-none rounded-full border-2 border-control bg-surface checked:border-primary checked:bg-primary checked:shadow-[inset_0_0_0_4px_var(--tibyan-surface)] focus-visible:outline-none"
        />
        <span className="flex min-w-0 flex-1 basis-40 flex-col break-words">
          <span>{label}</span>
          {note && (
            <span className="text-sm leading-[22px] font-medium text-ink-muted rtl:leading-6">
              {note}
            </span>
          )}
        </span>
        {marks}
      </label>
      {checked && children && <div className="border-t border-line p-4 sm:p-6">{children}</div>}
    </div>
  );
}
