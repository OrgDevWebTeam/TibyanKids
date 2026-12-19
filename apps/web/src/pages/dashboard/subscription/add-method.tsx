import { Button } from "@tibyan/ui";
import { useId, useRef, useState } from "react";
import { fill } from "@/features/auth/auth-rules";
import { formatMoney } from "@/features/subscription/money";
import { goToPayPal } from "@/features/subscription/paypal-visit";
import {
  type BillingAnswer,
  type Wallet,
  startMethod,
} from "@/features/subscription/subscription-api";
import { useI18n } from "@/i18n/locale-data";
import { type CardFormHandle } from "./card-form";
import { NEW_CARD, NEW_PAYPAL, walletOf } from "./new-methods";
import { ActionFailed, CARD_CLASS, useBilling } from "./parts";
import { PayOptions } from "./pay-options";
import { WalletDialog } from "./wallet-dialog";

type Props = {
  onClose: () => void;
  /** The card or wallet is saved, and whether it also paid what was due. */
  onSaved: (paid: boolean) => void;
  /** The page to come back to after PayPal. */
  returnTo: string;
};

/** Adding a way to pay: a card, a wallet, or an account on PayPal's own page. */
export function AddMethod({ onClose, onSaved, returnTo }: Props) {
  const { dict, locale } = useI18n();
  const t = dict.subscription;
  const m = t.methods;
  const { billing, keep } = useBilling();
  const id = useId();
  const card = useRef<CardFormHandle>(null);
  const [picked, setPicked] = useState(billing.cards ? NEW_CARD : NEW_PAYPAL);
  const [wallet, setWallet] = useState<Wallet>();
  const chosen = walletOf(picked);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();
  const off = billing.payments === "off";
  const wasDue = billing.subscription?.status === "past_due";
  const due = wasDue && billing.subscription?.nextPaymentCents;

  function saved(answer: BillingAnswer) {
    onSaved(wasDue && answer.subscription?.status === "active");
    keep(answer);
  }

  async function save() {
    if (chosen) return setWallet(chosen);
    setBusy(true);
    setProblem(undefined);
    if (picked === NEW_CARD) {
      const answer = await card.current?.save();
      setBusy(false);
      if (answer) saved(answer);
      return;
    }
    const result = await startMethod(locale);
    // On success the app is left, so the button stays busy until the browser goes
    if (result.ok && goToPayPal(result.data.approveUrl, returnTo)) return;
    setBusy(false);
    const code = result.ok ? undefined : result.error.code;
    setProblem(
      code === "payments_off" ? m.off : code === "too_many_methods" ? m.tooMany : m.unavailable,
    );
  }

  return (
    <section aria-labelledby={id} className={CARD_CLASS}>
      <h2 id={id} className="text-xl leading-7 font-bold text-ink rtl:leading-8">
        {m.addTitle}
      </h2>
      {(problem || off) && <ActionFailed>{problem ?? m.off}</ActionFailed>}
      <PayOptions
        labelledBy={id}
        picked={picked}
        onPick={(next) => {
          setPicked(next);
          setProblem(undefined);
        }}
        onlyNew
        disabled={busy}
        card={card}
      />
      {due && (
        <p className="leading-6 font-bold text-ink rtl:leading-7">
          {fill(m.addDue, { amount: formatMoney(locale, due) })}
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button loading={busy} disabled={off} onClick={() => void save()}>
          {chosen
            ? fill(t.wallets.save, { wallet: t.wallets.names[chosen] })
            : picked === NEW_CARD
              ? t.card.save
              : m.continue}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onClose}>
          {m.cancel}
        </Button>
      </div>
      <WalletDialog wallet={wallet} onClose={() => setWallet(undefined)} onSaved={saved} />
    </section>
  );
}
