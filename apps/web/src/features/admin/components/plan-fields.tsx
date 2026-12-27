import { useState } from "react";
import { isMoney, type Problem } from "@/features/admin/utils/plan-draft";
import { type PlanSettings } from "@/features/admin/utils/plan-types";
import type { PlanText } from "@/features/admin/utils/subscriptions";
import { fill } from "@/shared/utils/auth-rules";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { formatMoney } from "@/shared/utils/money";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// A plan's card that is changed where it stands (docs/contracts/admin-plans.md): every word, number
// and switch on it is a field. What is allowed always comes from the API.

export type Language = "en" | "ar";

type Range = [number, number];

/** What a field with a number needs: which ones are wrong. */
export type NumberFields = { wrong: Record<string, Problem> };

/** What all the fields of the page need. */
export type Editing = NumberFields & {
  /** The language the words are typed in. */
  language: Language;
  limits: PlanSettings["limits"];
  kinds: PlanSettings["kinds"];
  /** Save was pressed: also say which words are missing. */
  tried: boolean;
};

export const DOLLAR = "$",
  PERCENT = "%",
  MINUS = "−",
  PLUS = "+",
  ENDLESS = "∞";

/** Looks like the text it changes, with a faint line under it that says it can be typed over. */
export const TEXT = `min-w-0 rounded-md border border-transparent border-b-line bg-transparent text-ink hover:border-control hover:bg-surface focus:border-primary focus:bg-surface aria-[invalid=true]:border-danger ${FOCUS_RING}`;
/** A box to type in. */
export const INLINE = `min-w-0 rounded-lg border border-control bg-surface text-ink hover:border-control-hover focus:border-primary aria-[invalid=true]:border-danger ${FOCUS_RING}`;
export const SMALL_BUTTON = `inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-sm font-bold text-primary hover:bg-secondary disabled:text-ink-disabled ${FOCUS_RING}`;
export const ICON_BUTTON = `grid size-9 shrink-0 place-items-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-danger disabled:text-ink-disabled ${FOCUS_RING}`;

export const useWords = () => {
  const { dict, locale } = useI18n();
  return { t: dict.admin.plans, words: dict.subscription, locale };
};

export function Wrong({ id, children }: { id: string; children: string | undefined }) {
  return children ? (
    <p id={id} className="text-xs leading-5 font-bold text-danger">
      {children}
    </p>
  ) : null;
}

/** "Enter a number from 1 to 600", with dollars as dollars. */
export function useNumberProblem() {
  const { t, locale } = useWords();
  return (name: string, [min, max]: Range) => {
    const say = (value: number) =>
      isMoney(name) ? formatMoney(locale, value, false) : formatNumber(locale, value);
    return fill(t.between, { min: say(min), max: say(max) });
  };
}

type WordsProps = {
  field: string;
  label: string;
  value: PlanText;
  max: number;
  editing: Editing;
  placeholder?: string;
  className?: string;
  onChange: (value: PlanText) => void;
};

/** Words in the language that is being typed. It says when the other language is still missing. */
export function Words({
  field,
  label,
  value,
  max,
  editing: { language, wrong, tried },
  placeholder,
  className = "",
  onChange,
}: WordsProps) {
  const { t } = useWords();
  const other = language === "en" ? "ar" : "en";
  const problem = (["en", "ar"] as const).some((name) => wrong[`${field}.${name}`] === "twice")
    ? t.twice
    : !tried
      ? undefined
      : wrong[`${field}.${language}`]
        ? t.needed
        : wrong[`${field}.${other}`] && fill(t.alsoIn, { language: t.languages[other] });
  const id = `${field}.words`;
  return (
    <div className="min-w-0 flex-1">
      <textarea
        id={id}
        rows={(value[language] || placeholder || "").length > 24 ? 2 : 1}
        aria-label={`${label} (${t.languages[language]})`}
        aria-invalid={problem ? true : undefined}
        aria-describedby={problem ? `${id}-error` : undefined}
        dir={language === "ar" ? "rtl" : "ltr"}
        lang={language}
        maxLength={max}
        placeholder={placeholder}
        value={value[language]}
        className={`-mx-2 block field-sizing-content w-[calc(100%+1rem)] resize-none px-2 py-1 ${TEXT} ${className}`}
        // One line of a card has no line breaks
        onChange={(event) =>
          onChange({ ...value, [language]: event.target.value.replace(/\n/g, " ") })
        }
      />
      <Wrong id={`${id}-error`}>{problem}</Wrong>
    </div>
  );
}

type AmountProps = {
  field: string;
  /** Money when it ends with "Cents". */
  name?: string;
  label: string;
  value: string | null;
  range: Range;
  step?: number;
  unit?: string;
  editing: NumberFields;
  /** The number that comes back after "Unlimited". Without it there has to be a number. */
  first?: number;
  onChange: (value: string | null) => void;
};

/** A number with − and +, and "Unlimited" where a plan can have it. */
export function Amount({
  field,
  name = "count",
  label,
  value,
  range,
  step = 1,
  unit,
  editing,
  first,
  onChange,
}: AmountProps) {
  const { t } = useWords();
  const say = useNumberProblem();
  const [before, keep] = useState(String(first ?? ""));
  const problem = editing.wrong[field] ? say(name, range) : undefined;
  const [min, max] = isMoney(name) ? [range[0] / 100, range[1] / 100] : range;
  const now = Number(value);
  const move = (by: number) => {
    if (value === null) return onChange(before);
    // 30, 35, 40 and not 31, 36, 41
    const next =
      by > 0 ? Math.floor(now / step) * step + step : Math.ceil(now / step) * step - step;
    onChange(String(Math.min(max, Math.max(min, Number.isFinite(next) ? next : min))));
  };
  const button = (text: string, by: number, sign: string, end: boolean) => (
    <button
      type="button"
      aria-label={fill(text, { label })}
      disabled={end}
      className={`grid size-9 shrink-0 place-items-center text-lg font-bold text-primary hover:bg-secondary disabled:text-ink-disabled ${FOCUS_RING}`}
      onClick={() => move(by)}
    >
      {sign}
    </button>
  );
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-2">
        <div
          dir="ltr"
          className={`inline-flex h-9 items-center overflow-hidden rounded-lg border bg-surface ${problem ? "border-danger" : "border-control"}`}
        >
          {button(t.less, -1, MINUS, value !== null && now <= min)}
          {isMoney(name) && <span className="text-sm font-bold text-ink-muted">{DOLLAR}</span>}
          <input
            id={field}
            aria-label={label}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? `${field}-error` : undefined}
            inputMode={isMoney(name) ? "decimal" : "numeric"}
            autoComplete="off"
            maxLength={8}
            placeholder={value === null ? ENDLESS : ""}
            value={value ?? ""}
            className={`h-full w-12 bg-transparent text-center text-base font-bold text-ink placeholder:text-ink ${FOCUS_RING}`}
            onChange={(event) => onChange(event.target.value)}
          />
          {unit && <span className="text-sm font-bold text-ink-muted">{unit}</span>}
          {button(t.more, 1, PLUS, value !== null && now >= max)}
        </div>
        {first !== undefined && (
          <button
            type="button"
            aria-label={`${t.unlimited}: ${label}`}
            aria-pressed={value === null}
            className={`min-h-9 rounded-lg border px-2.5 text-xs font-bold ${FOCUS_RING} ${
              value === null
                ? "border-primary bg-primary text-on-primary"
                : "border-control bg-surface text-ink-muted hover:border-control-hover hover:text-ink"
            }`}
            onClick={() => {
              if (value === null) return onChange(before);
              if (value && !problem) keep(value);
              onChange(null);
            }}
          >
            {t.unlimited}
          </button>
        )}
      </div>
      <Wrong id={`${field}-error`}>{problem}</Wrong>
    </div>
  );
}

export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="relative flex min-h-9 cursor-pointer items-center justify-between gap-3 text-sm leading-5 font-medium text-ink">
      {label}
      <input
        type="checkbox"
        role="switch"
        className="peer absolute inset-0 z-1 cursor-pointer opacity-0"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className="flex h-6 w-11 shrink-0 items-center rounded-full bg-control p-0.5 peer-checked:bg-primary peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus after:size-5 after:rounded-full after:bg-surface after:transition-transform peer-checked:after:translate-x-5 motion-reduce:after:transition-none rtl:peer-checked:after:-translate-x-5"
      />
    </label>
  );
}
