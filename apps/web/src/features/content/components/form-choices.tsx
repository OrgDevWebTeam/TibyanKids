import { type ReactNode, useId } from "react";
import {
  AGE_BANDS,
  LEVELS,
  type AgeBand,
  type Level,
  ageLabel,
} from "@/features/content/utils/content-list";
import { useI18n } from "@/shared/i18n/locale-data";
import { FieldNote, noteOf } from "./form-parts";

/** Chips that can each be on or off (56px, primary when on), with one for all of them if asked. */
export function ToggleChips<Value extends string>({
  legend,
  options,
  chosen,
  onChange,
  all,
  hint,
  error,
  disabled = false,
}: {
  legend: string;
  options: readonly { value: Value; label: string }[];
  chosen: readonly Value[];
  onChange: (next: Value[]) => void;
  /** The first chip: every option at once, or none. */
  all?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
}) {
  const id = useId();
  const every = chosen.length === options.length;
  const chip = (on: boolean) =>
    `min-h-14 rounded-full border-2 px-5 leading-6 font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-not-allowed ${
      on
        ? "border-primary bg-secondary text-on-secondary"
        : `bg-surface text-ink enabled:hover:border-control-hover disabled:text-ink-disabled ${error ? "border-danger" : "border-control"}`
    }`;
  return (
    <fieldset
      disabled={disabled}
      aria-describedby={noteOf(id, error, hint)}
      className="flex min-w-0 flex-col gap-2"
    >
      <legend className="mb-2 leading-6 font-bold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {all && (
          <button
            type="button"
            aria-pressed={every}
            onClick={() => onChange(every ? [] : options.map((option) => option.value))}
            className={chip(every)}
          >
            {all}
          </button>
        )}
        {options.map(({ value, label }) => {
          const on = chosen.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() =>
                onChange(on ? chosen.filter((other) => other !== value) : [...chosen, value])
              }
              className={chip(on)}
            >
              {label}
            </button>
          );
        })}
      </div>
      <FieldNote id={id} hint={hint} error={error} />
    </fieldset>
  );
}

type ChipsProps<Value> = {
  chosen: readonly Value[];
  onChange: (next: Value[]) => void;
  hint?: string;
  error?: string;
  disabled?: boolean;
};

/** One, several or all of the age bands. */
export function AgeChips(props: ChipsProps<AgeBand>) {
  const { dict, locale } = useI18n();
  const t = dict.contentAdmin.add;
  return (
    <ToggleChips
      legend={t.age}
      all={t.who.all}
      options={AGE_BANDS.map((value) => ({ value, label: ageLabel(value, locale) }))}
      {...props}
    />
  );
}

/** One, several or all of the levels. */
export function LevelChips(props: ChipsProps<Level>) {
  const { dict } = useI18n();
  const { who } = dict.contentAdmin.add;
  const { levels } = dict.contentAdmin.content;
  return (
    <ToggleChips
      legend={who.level}
      all={who.allLevels}
      options={LEVELS.map((value) => ({ value, label: levels[value] }))}
      {...props}
    />
  );
}

const RADIO_DOT =
  "grid size-6 shrink-0 place-items-center rounded-full border-2 border-control peer-checked:border-primary peer-checked:bg-primary";

/** A radio card (Ola's "Keep challenges" / "Leave challenges out"): icon, title, hint and dot. */
export function ChoiceCard({
  name,
  checked,
  onChange,
  icon,
  title,
  hint,
  disabled = false,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  icon: ReactNode;
  title: string;
  hint: string;
  /** Kept as it is, such as the category of a published lesson. */
  disabled?: boolean;
}) {
  return (
    <label
      className={`flex min-h-18 items-center ${disabled ? "" : "cursor-pointer"} gap-3 rounded-card border-2 p-3.5 has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${
        checked
          ? "border-primary bg-secondary/60"
          : `border-line bg-surface ${disabled ? "" : "hover:border-control"}`
      }`}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`grid size-10 shrink-0 place-items-center rounded-lg text-primary ${checked ? "bg-surface" : "bg-secondary"}`}
      >
        {icon}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="leading-6 font-bold text-ink">{title}</span>
        <span className="text-[13px] leading-5 font-medium text-ink-muted">{hint}</span>
      </span>
      <span aria-hidden="true" className={RADIO_DOT}>
        <span className={`size-2 rounded-full bg-surface ${checked ? "" : "hidden"}`} />
      </span>
    </label>
  );
}

/** Chips where one is chosen (Ola's "Where it happens"): 56px, primary when chosen. */
export function ChipChoice<Value extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  error,
}: {
  legend: string;
  name: string;
  options: { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value) => void;
  error?: string;
}) {
  const id = useId();
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${id}-error` : undefined}>
      <legend className="mb-2 leading-6 font-bold text-ink">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const on = option.value === value;
          return (
            <label
              key={option.value}
              className={`flex min-h-14 cursor-pointer items-center rounded-full border-2 px-4 leading-6 font-bold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus ${
                on
                  ? "border-primary bg-secondary text-on-secondary"
                  : `bg-surface text-ink hover:border-control-hover ${error ? "border-danger" : "border-control"}`
              }`}
            >
              <input
                type="radio"
                name={name}
                checked={on}
                onChange={() => onChange(option.value)}
                className="sr-only"
              />
              {option.label}
            </label>
          );
        })}
      </div>
      <FieldNote id={id} error={error} />
    </fieldset>
  );
}
