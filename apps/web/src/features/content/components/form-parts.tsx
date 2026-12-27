import { type KeyboardEvent, useId, useState } from "react";
import { ELEVATION_3, filterFieldClasses } from "@/shared/components/filter-select";
import { CircleAlertIcon } from "@/shared/components/dashboard-icons";
import { ChevronDownIcon } from "@/shared/components/session-icons";

// The fields of Ola's Add content forms: a list with a placeholder, a switch, the day field with its
// calendar, and the languages of a form. Each has its label, hint and error, linked for screen readers.

/** A hint under a field, or its error in its place (Caption, danger, with the alert icon). */
export function FieldNote({
  id,
  hint,
  error,
  dir,
  icon = true,
}: {
  id: string;
  hint?: string;
  error?: string;
  dir?: "rtl" | "ltr";
  /** The design draws the list's error (Planet) without the icon. */
  icon?: boolean;
}) {
  if (error) {
    return (
      <p
        id={`${id}-error`}
        dir={dir}
        className="flex items-start gap-1.5 text-[13px] leading-5 font-medium text-danger"
      >
        {icon && <CircleAlertIcon className="mt-0.5 size-4 shrink-0" />}
        <span>{error}</span>
      </p>
    );
  }
  if (!hint) return null;
  return (
    <p id={`${id}-hint`} dir={dir} className="text-[13px] leading-5 font-medium text-ink-muted">
      {hint}
    </p>
  );
}

/** The id of the text that explains the field. */
export const noteOf = (id: string, error?: string, hint?: string) =>
  error ? `${id}-error` : hint ? `${id}-hint` : undefined;

/** A list with a placeholder (Forms/Select): 64px, and red when it has an error. */
export function FormSelect<Value extends string>({
  label,
  placeholder,
  options,
  value,
  onChange,
  hint,
  error,
  disabled = false,
}: {
  label: string;
  placeholder?: string;
  /** The type list once the content is saved: its type cannot change. */
  disabled?: boolean;
  options: { value: Value; label: string }[];
  value: Value | null;
  onChange: (value: Value) => void;
  hint?: string;
  error?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const chosen = options.findIndex((option) => option.value === value);
  const last = options.length - 1;

  function show() {
    setActive(Math.max(chosen, 0));
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (option) onChange(option.value);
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
    else choose(active);
  }

  return (
    <div className="relative flex min-w-0 flex-col gap-2">
      <span id={`${id}-label`} className="leading-6 font-bold text-ink">
        {label}
      </span>
      <button
        type="button"
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-describedby={noteOf(id, error, hint)}
        aria-invalid={error ? true : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
        className={`${filterFieldClasses(open)} bg-surface ${error && !open ? "border-danger!" : ""}`}
      >
        <bdi className="min-w-0 flex-1 truncate">{options[chosen]?.label ?? placeholder}</bdi>
        <ChevronDownIcon
          className={`size-5 shrink-0 text-ink-muted motion-safe:transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      <ul
        id={`${id}-list`}
        role="listbox"
        aria-labelledby={`${id}-label`}
        className={`absolute inset-x-0 top-[5.5rem] z-20 max-h-80 flex-col gap-1 overflow-y-auto rounded-2xl bg-secondary p-2 ${ELEVATION_3} ${open ? "flex" : "hidden"}`}
      >
        {options.map((option, index) => (
          // The focus stays on the field, whose keys work the list.
          // eslint-disable-next-line jsx-a11y/click-events-have-key-events
          <li
            key={option.value}
            id={`${id}-${index}`}
            role="option"
            aria-selected={index === chosen}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(index)}
            className={`flex min-h-11 shrink-0 cursor-pointer items-center rounded-lg px-3 py-1 leading-6 font-medium text-ink ${
              index === active ? "bg-surface/60" : ""
            }`}
          >
            <bdi className="min-w-0 flex-1">{option.label}</bdi>
          </li>
        ))}
      </ul>
      <FieldNote id={id} hint={hint} error={error} icon={false} />
    </div>
  );
}

/** A switch (Forms/Toggle): 48 by 28, primary when on. */
export function Switch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <label htmlFor={id} className="leading-6 font-bold text-ink">
        {label}
      </label>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-7 w-12 shrink-0 rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus ${
          checked ? "bg-primary" : "bg-control"
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-1 size-5 rounded-full bg-surface motion-safe:transition-[inset-inline-start] ${
            checked ? "start-6" : "start-1"
          }`}
        />
      </button>
    </div>
  );
}
