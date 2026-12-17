import { useId, useState } from "react";
import { fill } from "@/features/auth/auth-rules";
import { ShieldCheckIcon } from "@/features/dashboard/dashboard-icons";
import { formatMoney } from "@/features/subscription/money";
import { goToPayPal } from "@/features/subscription/paypal-visit";
import { startMethod } from "@/features/subscription/subscription-api";
import { useI18n } from "@/i18n/locale-data";
import { DashboardDialog } from "../dashboard-dialog";
import { ActionFailed, DIALOG_TITLE, DIALOG_WIDTH, DialogButtons, useBilling } from "./parts";

type Props = {
  open: boolean;
  onClose: () => void;
  /** The page to come back to after PayPal. */
  returnTo: string;
};

/**
 * Adding a way to pay. The design has a card form here; with PayPal the parent signs in on PayPal's
 * own page instead, so no card number is ever typed in the app.
 */
export function AddAccountDialog({ open, onClose, returnTo }: Props) {
  const { dict, locale } = useI18n();
  const m = dict.subscription.methods;
  const { billing } = useBilling();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const off = billing.payments === "off";
  const due = billing.subscription?.status === "past_due" && billing.subscription.nextPaymentCents;

  async function start() {
    setBusy(true);
    setProblem(undefined);
    const result = await startMethod(locale);
    // On success the app is left, so the button stays busy until the browser goes
    if (result.ok && goToPayPal(result.data.approveUrl, returnTo)) return;
    setBusy(false);
    const code = result.ok ? undefined : result.error.code;
    setProblem(
      code === "payments_off" ? m.off : code === "too_many_methods" ? m.tooMany : m.unavailable,
    );
  }

  function close() {
    setProblem(undefined);
    onClose();
  }

  return (
    <DashboardDialog
      open={open}
      labelledBy={id}
      width={DIALOG_WIDTH}
      onEscape={busy ? undefined : close}
    >
      <h2 id={id} className={DIALOG_TITLE}>
        {m.addTitle}
      </h2>
      {(problem || off) && <ActionFailed>{problem ?? m.off}</ActionFailed>}
      <p className="flex gap-3 leading-6 font-medium text-ink-muted rtl:leading-7">
        <ShieldCheckIcon className="mt-0.5 size-6 shrink-0 text-primary" />
        {m.addBody}
      </p>
      {due && (
        <p className="leading-6 font-bold text-ink rtl:leading-7">
          {fill(m.addDue, { amount: formatMoney(locale, due) })}
        </p>
      )}
      <DialogButtons
        confirm={m.continue}
        onConfirm={() => {
          if (!off) void start();
        }}
        cancel={m.cancel}
        onCancel={close}
        busy={busy}
      />
    </DashboardDialog>
  );
}
