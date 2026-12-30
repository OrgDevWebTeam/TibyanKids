import { TextField } from "@tibyan/ui";
import { CHILD_PIN_LENGTH, checkNewPin } from "@/shared/utils/child-form";
import { useI18n } from "@/shared/i18n/locale-data";

// A new child PIN, typed twice so a slip of the finger never locks the child out (2026-12-30).
// On Add child, where it is required, and after "Forgot PIN?" on the child's PIN screen.

export type PinPair = { pin: string; again: string };
export const EMPTY_PIN_PAIR: PinPair = { pin: "", again: "" };

/** What is wrong with the two PINs, or null when they are ready to save. */
export function pinPairProblem(pair: PinPair): "short" | "mismatch" | null {
  if (!checkNewPin(pair.pin).complete) return "short";
  if (checkNewPin(pair.again).pin !== checkNewPin(pair.pin).pin) return "mismatch";
  return null;
}

/** The PIN to send: Latin digits only. */
export const pinOf = (pair: PinPair) => checkNewPin(pair.pin).pin;

type NewPinFieldsProps = {
  /** Prefix of the two fields' ids: `${id}-pin` takes focus first. */
  id: string;
  pair: PinPair;
  onChange: (pair: PinPair) => void;
  /** After a submit: the problems are shown on their fields. */
  checked: boolean;
};

export function NewPinFields({ id, pair, onChange, checked }: NewPinFieldsProps) {
  const t = useI18n().dict.newPin;
  const problem = checked ? pinPairProblem(pair) : null;
  // Digits only, shown left to right; a phone opens its number pad.
  const field = {
    dir: "ltr" as const,
    inputMode: "numeric" as const,
    autoComplete: "off",
    maxLength: CHILD_PIN_LENGTH,
    "aria-required": "true" as const,
    className: "h-16 text-[24px] font-bold tracking-[0.25em]",
  };
  return (
    <div className="flex flex-col gap-4">
      <TextField
        id={`${id}-pin`}
        label={t.label}
        hint={t.hint}
        error={problem === "short" ? t.short : undefined}
        value={checkNewPin(pair.pin).pin}
        onChange={(event) => onChange({ ...pair, pin: event.target.value })}
        {...field}
      />
      <TextField
        id={`${id}-again`}
        label={t.again}
        error={problem === "mismatch" ? t.mismatch : undefined}
        value={checkNewPin(pair.again).pin}
        onChange={(event) => onChange({ ...pair, again: event.target.value })}
        {...field}
      />
    </div>
  );
}
