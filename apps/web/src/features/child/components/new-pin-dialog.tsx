import { AlertBanner, Button, Dialog } from "@tibyan/ui";
import { type FormEvent, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { setChildPin } from "@/shared/api/children-api";
import {
  EMPTY_PIN_PAIR,
  NewPinFields,
  type PinPair,
  pinOf,
  pinPairProblem,
} from "@/shared/components/new-pin-fields";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// "Forgot your PIN?" on the child's PIN screen, once the parent gate let a grown-up through
// (2026-12-30; Ola drew none). A new PIN also ends a lock (PUT /children/:id/pin).

type NewPinDialogProps = {
  childId: string;
  name: string;
  onClose: () => void;
  /** The PIN is saved: the child's world opens. */
  onSaved: () => void;
};

const FORM = "new-pin-form";

export function NewPinDialog({ childId, name, onClose, onSaved }: NewPinDialogProps) {
  const { dict } = useI18n();
  const t = dict.forgotPin;
  const [pins, setPins] = useState<PinPair>(EMPTY_PIN_PAIR);
  const [checked, setChecked] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");

  useEffect(() => document.getElementById("forgot-pin-pin")?.focus(), []);

  async function save(event: FormEvent) {
    event.preventDefault();
    flushSync(() => setChecked(true));
    if (pinPairProblem(pins)) {
      document.querySelector<HTMLElement>(`#${FORM} [aria-invalid=true]`)?.focus();
      return;
    }
    const session = getSession();
    if (session.status !== "signed-in") return;
    setState("saving");
    const result = await setChildPin(session.token, childId, pinOf(pins));
    if (!result.ok) return setState("failed");
    onSaved();
  }

  return (
    <Dialog
      open
      title={t.title.replace("{name}", name)}
      closeLabel={t.cancel}
      onClose={onClose}
      actions={
        <>
          <Button variant="ghost" disabled={state === "saving"} onClick={onClose}>
            {t.cancel}
          </Button>
          <Button type="submit" form={FORM} loading={state === "saving"}>
            {t.save}
          </Button>
        </>
      }
    >
      <form
        id={FORM}
        noValidate
        onSubmit={(event) => void save(event)}
        className="flex flex-col gap-4"
      >
        <p className="text-ink-muted">{t.intro}</p>
        {state === "failed" && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
        <NewPinFields id="forgot-pin" pair={pins} onChange={setPins} checked={checked} />
      </form>
    </Dialog>
  );
}
