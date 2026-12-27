import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, TextField } from "@tibyan/ui";
import { ReauthDialog } from "./reauth-dialog";
import { centsOf, type Refundable } from "@/features/admin/utils/revenue";
import { formatAmount } from "@/features/admin/utils/subscriptions";
import { useI18n } from "@/shared/i18n/locale-data";

// Gives a payment back: how much first, then the admin's password. A refund PayPal has not finished
// goes straight to the password, for the same amount.

type Props = {
  token: string;
  row: Refundable;
  currency: string;
  close: () => void;
  /** Something may have changed: read the list again. */
  changed: () => void;
};

/** Gives money back for one payment. */
export function RefundDialog({ token, row, currency, close, changed }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.admin.revenue.refund;
  const { paymentId, left, refunded, waiting } = row.refund;
  const modal = useRef<HTMLDialogElement>(null);
  const [amount, type] = useState((left / 100).toFixed(2));
  const [wrong, warn] = useState(false);
  const [cents, confirm] = useState<number | null>(waiting);
  const money = (value: number) => formatAmount(locale, value, currency);
  useEffect(() => {
    modal.current?.showModal();
  }, []);

  if (cents !== null)
    return (
      <ReauthDialog
        token={token}
        operations={[
          {
            path: `/revenue/payments/${paymentId}/refund`,
            values: { amountCents: cents, refundedCents: refunded },
          },
        ]}
        title={t.title + " " + money(cents)}
        summary={<bdi>{[row.customer, row.receipt, row.paidWith].filter(Boolean).join(" · ")}</bdi>}
        risk={t.risk}
        riskTitle={t.riskTitle}
        problems={t.problems}
        conflict={t.problems.stale}
        success={t.success}
        close={changed}
        finish={changed}
      />
    );

  function next(event: FormEvent) {
    event.preventDefault();
    const typed = centsOf(amount, left);
    if (typed === null) warn(true);
    else confirm(typed);
  }
  return (
    <dialog
      ref={modal}
      aria-labelledby="refund-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      className="m-auto w-[min(28rem,94vw)] rounded-3xl bg-surface p-6 text-start text-sm leading-relaxed text-ink backdrop:bg-black/60"
    >
      <form onSubmit={next} noValidate className="grid gap-4">
        <div>
          <h2 id="refund-title" className="text-xl font-bold">
            {t.title}
          </h2>
          <p className="text-ink-muted">{t.help}</p>
        </div>
        <TextField
          id="refund-amount"
          label={t.amount + " (" + currency + ")"}
          hint={t.most + " " + money(left)}
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          value={amount}
          error={wrong ? t.wrong : undefined}
          onChange={(e) => {
            type(e.target.value);
            warn(false);
          }}
        />
        <p className="text-ink-muted">{t.plan}</p>
        <footer className="flex flex-wrap justify-end gap-3">
          <Button type="button" variant="ghost" onClick={close}>
            {dict.admin.customers.cancel}
          </Button>
          <Button type="submit">{t.next}</Button>
        </footer>
      </form>
    </dialog>
  );
}
