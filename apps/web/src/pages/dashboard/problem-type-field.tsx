import { CircleAlertIcon } from "@tibyan/ui";
import { type KeyboardEvent, useId, useState } from "react";
import { CheckIcon, ChevronDownIcon } from "@/features/dashboard/dashboard-icons";
import { PROBLEM_TYPES, type ProblemType } from "@/features/report/report-form";

// Problem type (section 9, "Dropdown open"): the list opens in the page under the field and pushes
// the rest down, with a check on the chosen type. A select-only combobox: focus stays on the
// field; the arrows, Home and End move, Enter or Space chooses, and Escape or Tab closes.

/** The design's red asterisk; aria-required says it to assistive tech. */
export function RequiredMark() {
  return <span aria-hidden="true" className="text-danger after:content-['_*']" />;
}

type ProblemTypeFieldProps = {
  label: string;
  placeholder: string;
  names: Record<ProblemType, string>;
  value: ProblemType | "";
  error?: string;
  disabled?: boolean;
  onChange: (type: ProblemType) => void;
};

export function ProblemTypeField({
  label,
  placeholder,
  names,
  value,
  error,
  disabled,
  onChange,
}: ProblemTypeFieldProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const last = PROBLEM_TYPES.length - 1;

  function show() {
    setActive(value ? PROBLEM_TYPES.indexOf(value) : 0);
    setOpen(true);
  }

  function choose(type: ProblemType) {
    onChange(type);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent) {
    const { key } = event;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(key)) {
        event.preventDefault();
        show();
      }
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End", "Enter", " ", "Escape"].includes(key)) return;
    event.preventDefault();
    if (key === "ArrowDown") setActive(Math.min(active + 1, last));
    else if (key === "ArrowUp") setActive(Math.max(active - 1, 0));
    else if (key === "Home") setActive(0);
    else if (key === "End") setActive(last);
    else if (key === "Escape") setOpen(false);
    else choose(PROBLEM_TYPES[active]!);
  }

  return (
    <div className="flex flex-col gap-2">
      <span id={`${id}-label`} className="leading-6 font-bold text-ink">
        {label}
        <RequiredMark />
      </span>
      <button
        type="button"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-required="true"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${PROBLEM_TYPES[active]}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className={[
          "flex min-h-control w-full items-center justify-between gap-2 rounded-control border-2 bg-surface px-4 text-start leading-6 font-medium",
          "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus",
          "hover:border-control-hover focus:border-primary aria-[invalid=true]:border-danger",
          "disabled:bg-surface-muted disabled:text-ink-disabled disabled:hover:border-control",
          open ? "border-primary" : "border-control",
          value ? "text-ink" : "text-ink-muted",
        ].join(" ")}
      >
        {value ? names[value] : placeholder}
        <ChevronDownIcon
          className={`size-5 shrink-0 motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-labelledby={`${id}-label`}
        className={`flex-col gap-1 rounded-control border border-line bg-surface p-2 shadow-[0_2px_6px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)] ${open ? "flex" : "hidden"}`}
      >
        {PROBLEM_TYPES.map((type, index) => (
          // The focus stays on the field, whose keys work the list.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events
          <li
            key={type}
            id={`${id}-${type}`}
            role="option"
            aria-selected={type === value}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(type)}
            className={`flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 leading-6 font-medium ${
              type === value ? "text-on-secondary" : "text-ink"
            } ${index === active ? "bg-secondary" : ""}`}
          >
            {names[type]}
            {type === value && <CheckIcon className="size-5 shrink-0 text-primary" />}
          </li>
        ))}
      </ul>
      {error && (
        <p
          id={`${id}-error`}
          className="flex items-start gap-1.5 text-caption font-medium text-danger"
        >
          <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
