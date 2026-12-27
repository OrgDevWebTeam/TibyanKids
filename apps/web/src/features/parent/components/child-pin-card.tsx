import { AlertBanner, Button, TextField } from "@tibyan/ui";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { CHILD_PIN_LENGTH, checkNewPin } from "@/shared/utils/child-form";
import { getChildPin, setChildPin } from "@/shared/api/children-api";
import { LockIcon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// "Child PIN" on Child Profile (Figma "Parent Dashboard", section 7, PD/Child PIN card): View,
// Edit and Saved. View shows the PIN itself, as the design does, or that there is no PIN yet with a
// button to set it. The API gives it to the child's own parent only. Any four digits can be saved
// (the design refused easy ones). PIN digits always run left to right.

/** While it loads, and for a PIN from before the API could show one. */
const MASK = "••••";

const CARD =
  "flex flex-col gap-4 rounded-card border border-line bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

type CardState = "view" | "edit" | "saved";

type ChildPinCardProps = {
  childId: string;
  hasPin: boolean;
  /** Opens on the PIN field when there is no PIN yet (a child just added). */
  startEditing?: boolean;
  /** After a new PIN is saved, so the profile reads `hasPin` again. */
  onSaved: () => void;
};

/** Sets or changes the child's PIN. */
export function ChildPinCard({ childId, hasPin, startEditing, onSaved }: ChildPinCardProps) {
  const { dict } = useI18n();
  const t = dict.dashboard.childPin;
  const titleId = useId();
  const [state, setState] = useState<CardState>(startEditing && !hasPin ? "edit" : "view");
  const card = useRef<HTMLElement>(null);
  /** undefined: not read yet. */
  const [pin, setPin] = useState<string | null>();

  useEffect(() => {
    const session = getSession();
    if (!hasPin || session.status !== "signed-in") return;
    let live = true;
    void getChildPin(session.token, childId).then((result) => {
      // One saved meanwhile stays
      if (live && result.ok) setPin((now) => now ?? result.data);
    });
    return () => {
      live = false;
    };
  }, [childId, hasPin]);

  function finish(saved?: string) {
    setState(saved ? "saved" : "view");
    if (saved) {
      setPin(saved);
      onSaved();
    }
    // Back on the Change PIN button, which is the card's only button in View.
    requestAnimationFrame(() => card.current?.querySelector<HTMLElement>("button")?.focus());
  }

  return (
    <section ref={card} aria-labelledby={titleId} className={CARD}>
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="grid size-12 shrink-0 place-items-center rounded-full bg-secondary text-primary"
        >
          <LockIcon className="size-6" />
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 id={titleId} className="text-lg leading-6 font-bold text-ink">
            {t.title}
          </h2>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.caption}</p>
        </div>
      </div>

      {state === "edit" ? (
        <PinForm childId={childId} onDone={finish} />
      ) : (
        <>
          {/* Always there, so the confirmation is read out when it appears. */}
          <div role="status" className="empty:hidden">
            {state === "saved" && <AlertBanner tone="success">{t.saved}</AlertBanner>}
          </div>
          {hasPin ? (
            <p
              dir="ltr"
              aria-label={pin ? undefined : t.isSet}
              className="self-start text-[32px] leading-8 font-bold tracking-[0.25em] text-ink"
            >
              {pin ?? MASK}
            </p>
          ) : (
            <p className="leading-6 font-medium text-ink">{t.notSet}</p>
          )}
          {hasPin && pin === null && (
            <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.olderPin}</p>
          )}
          <Button variant="secondary" className="self-start" onClick={() => setState("edit")}>
            {hasPin ? t.change : t.set}
          </Button>
        </>
      )}
    </section>
  );
}

type PinFormProps = {
  childId: string;
  /** `saved`: the new PIN; none when it was cancelled. */ onDone: (saved?: string) => void;
};

/** Edit: one field for the new PIN, then Save PIN or Cancel. */
function PinForm({ childId, onDone }: PinFormProps) {
  const { dict } = useI18n();
  const t = dict.dashboard.childPin;
  const [typed, setTyped] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const check = checkNewPin(typed);
  const fieldId = `child-pin-${childId}`;

  // The field takes focus when the card opens for editing, as the design's Edit state shows.
  useEffect(() => document.getElementById(fieldId)?.focus(), [fieldId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!check.complete) return;
    const session = getSession();
    if (session.status !== "signed-in") return;
    setSaving(true);
    setFailed(false);
    const result = await setChildPin(session.token, childId, check.pin);
    setSaving(false);
    if (!result.ok) return setFailed(true);
    onDone(check.pin);
  }

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      {failed && <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>}
      <TextField
        id={fieldId}
        label={t.newPin}
        hint={t.hint}
        // Digits only, shown left to right; a phone opens its number pad.
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        maxLength={CHILD_PIN_LENGTH}
        value={check.pin}
        onChange={(event) => setTyped(event.target.value)}
        className="h-16 text-[24px] font-bold tracking-[0.25em]"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" loading={saving} disabled={!check.complete}>
          {t.save}
        </Button>
        <Button variant="ghost" disabled={saving} onClick={() => onDone()}>
          {t.cancel}
        </Button>
      </div>
    </form>
  );
}
