import { AlertBanner, StatusBadge } from "@tibyan/ui";
import { useId, useState } from "react";
import { fill } from "@/features/auth/auth-rules";
import {
  type BillingAnswer,
  type Wallet,
  finishMethod,
  startWallet,
} from "@/features/subscription/subscription-api";
import { useI18n } from "@/i18n/locale-data";
import { DashboardDialog } from "../dashboard-dialog";
import { WalletMark } from "./card-marks";
import { DIALOG_TITLE, DialogButtons, Rows } from "./parts";

type Props = {
  wallet: Wallet | undefined;
  /** What is paid now, written; nothing where a method is only saved. */
  amount?: string;
  onClose: () => void;
  onSaved: (answer: BillingAnswer) => void;
};

/**
 * Where Google Pay or Apple Pay would open its own window. Only with the API's pretend payments: a
 * real wallet has to be connected first, and then its own button and window take this one's place.
 */
export function WalletDialog({ wallet, amount, onClose, onSaved }: Props) {
  const t = useI18n().dict.subscription;
  const w = t.wallets;
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const name = wallet && w.names[wallet];

  function close() {
    setProblem(undefined);
    onClose();
  }

  async function confirm() {
    if (!wallet) return;
    setBusy(true);
    setProblem(undefined);
    const started = await startWallet(wallet);
    const result = started.ok ? await finishMethod() : started;
    setBusy(false);
    if (result.ok) return onSaved(result.data);
    setProblem(
      result.error.code === "too_many_methods" ? t.methods.tooMany : t.overview.actionFailed,
    );
  }

  return (
    <DashboardDialog
      open={wallet !== undefined}
      labelledBy={id}
      width="sm:max-w-[440px]"
      onEscape={busy ? undefined : close}
    >
      {wallet && (
        <>
          <div className="flex items-center justify-between gap-3">
            <WalletMark wallet={wallet} large />
            <StatusBadge tone="warning">{w.test}</StatusBadge>
          </div>
          <div className="flex flex-col gap-1">
            <h2 id={id} className={DIALOG_TITLE}>
              {amount ? fill(w.payWith, { wallet: name ?? "" }) : name}
            </h2>
            <p className="leading-6 font-medium text-ink-muted rtl:leading-7">{w.testBody}</p>
          </div>
          {problem && <AlertBanner tone="danger">{problem}</AlertBanner>}
          <Rows
            rows={[
              { label: w.to, value: w.merchant },
              { label: t.card.title, value: <bdi dir="ltr">{w.testCard}</bdi> },
              amount && { label: t.review.today, value: amount },
            ]}
          />
          <DialogButtons
            confirm={amount ? fill(t.review.pay, { amount }) : fill(w.save, { wallet: name ?? "" })}
            onConfirm={() => void confirm()}
            cancel={t.methods.cancel}
            onCancel={close}
            busy={busy}
          />
        </>
      )}
    </DashboardDialog>
  );
}
