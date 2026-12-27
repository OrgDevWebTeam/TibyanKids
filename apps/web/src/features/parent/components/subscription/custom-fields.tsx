import { type ReactNode, useId } from "react";
import { fill } from "@/shared/utils/auth-rules";
import { type BookOpenIcon, CheckIcon } from "@/shared/components/dashboard-icons";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { useI18n } from "@/shared/i18n/locale-data";

export const EXTRAS = ["teacherReview", "levelUp"] as const;

type GroupProps = { label: string; hint?: string; columns: string; children: ReactNode };

/** A titled group of choices. */
export function Group({ label, hint, columns, children }: GroupProps) {
  return (
    // A fieldset draws its legend over its own border, so the line above is this box's
    <div>
      <fieldset>
        <legend className="mb-3 leading-6 font-bold text-ink">{label}</legend>
        {hint && <p className="-mt-2 mb-3 text-sm leading-6 font-medium text-ink-muted">{hint}</p>}
        <div className={`grid gap-3 ${columns}`}>{children}</div>
      </fieldset>
    </div>
  );
}

type ChoiceProps = {
  type: "checkbox" | "radio";
  name?: string;
  Icon?: typeof BookOpenIcon;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
};

/** A tile to tick, or one of several to choose from. */
export function Choice({ type, name, Icon, checked, onChange, children }: ChoiceProps) {
  return (
    // The border is drawn inside (a ring), so a chosen tile keeps its size.
    <label className="relative flex min-h-16 cursor-pointer items-center gap-3 rounded-2xl bg-surface px-4 py-3 leading-6 font-bold text-ink inset-ring inset-ring-[var(--tibyan-border)] hover:bg-surface-muted has-checked:bg-background has-checked:inset-ring-2 has-checked:inset-ring-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      {Icon && (
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-secondary text-primary"
        >
          <Icon className="size-5" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">{children}</span>
      <span
        aria-hidden="true"
        className={`grid size-6 shrink-0 place-items-center border-2 ${
          type === "radio" ? "rounded-full" : "rounded-lg"
        } ${checked ? "border-primary bg-primary text-on-primary" : "border-control bg-surface"}`}
      >
        {checked && <CheckIcon className="size-4" />}
      </span>
    </label>
  );
}

type StepperProps = {
  label: string;
  hint?: string;
  value: number;
  text: string;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
};

/** A number with buttons for less and more. */
export function Stepper({
  label,
  hint,
  value,
  text,
  min,
  max,
  step: by = 1,
  onChange,
}: StepperProps) {
  const t = useI18n().dict.subscription.custom;
  const id = useId();

  const step = (change: number, sign: string, name: string) => {
    // Never past the end, also when it was lowered since the family bought its plan
    const next = change < 0 ? Math.min(max, value + change) : value + change;
    const off = next < min || next > max;
    return (
      // At the limit it stays focusable, so the keyboard does not lose its place.
      <button
        type="button"
        aria-label={fill(name, { label })}
        aria-disabled={off || undefined}
        onClick={() => {
          if (!off) onChange(next);
        }}
        className={`grid size-11 shrink-0 place-items-center rounded-full border border-[var(--tibyan-border)] bg-surface text-xl leading-none font-bold text-ink hover:bg-surface-muted aria-disabled:cursor-not-allowed aria-disabled:text-ink-disabled aria-disabled:hover:bg-surface ${FOCUS_RING}`}
      >
        <span aria-hidden="true">{sign}</span>
      </button>
    );
  };

  return (
    <div
      role="group"
      aria-labelledby={id}
      aria-describedby={hint && `${id}-hint`}
      className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3"
    >
      <div className="flex max-w-md flex-col gap-1">
        <p id={id} className="leading-6 font-bold text-ink">
          {label}
        </p>
        {hint && (
          <p id={`${id}-hint`} className="text-sm leading-6 font-medium text-ink-muted">
            {hint}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 rounded-full border border-line bg-background p-1.5">
        {step(-by, "−", t.less)}
        <span aria-live="polite" className="min-w-24 text-center leading-6 font-bold text-ink">
          {text}
        </span>
        {step(by, "+", t.more)}
      </div>
    </div>
  );
}
