import { CircleAlertIcon } from "@tibyan/ui";
import { type KeyboardEvent, type ReactNode, useId, useState } from "react";
import { type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { ELEVATION_3, filterFieldClasses } from "@/features/sessions/filter-select";
import { DayButton } from "@/features/sessions/month-days";
import { monthTitle } from "@/features/sessions/session-format";
import { CalendarIcon } from "@/features/dashboard/dashboard-icons";
import { ChevronBackIcon, ChevronDownIcon } from "@/features/sessions/session-icons";
import {
  type CalendarDay,
  addDays,
  dayAsDate,
  daysBetween,
  firstOfMonth,
  monthWeeks,
  nextMonth,
  sameDay,
} from "@/features/sessions/weekly-time";

// The fields of Ola's Add content forms: a list with a placeholder, the Daily switch and the day
// field with its calendar. Each has its label, hint and error, linked for screen readers.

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
}: {
  label: string;
  placeholder?: string;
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

/** The Daily switch (Forms/Toggle): 48 by 28, primary when on. */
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

const toDay = (value: string): CalendarDay => {
  const [year, month, day] = value.split("-").map(Number);
  return { year: year ?? 1970, month: month ?? 1, day: day ?? 1 };
};
const toValue = ({ year, month, day }: CalendarDay) =>
  `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

/** "Monday, 22 Dec 2025" and "الإثنين، 22 ديسمبر 2025", as the design writes the day. */
export function fieldDay(locale: Locale, value: string) {
  const date = dayAsDate(toDay(value));
  const part = (options: Intl.DateTimeFormatOptions) =>
    formatDate(locale, date, { timeZone: "UTC", ...options });
  const comma = locale === "ar" ? "، " : ", ";
  return `${part({ weekday: "long" })}${comma}${part({ day: "numeric" })} ${part({ month: locale === "ar" ? "long" : "short" })} ${part({ year: "numeric" })}`;
}

const A_SUNDAY: CalendarDay = { year: 2026, month: 11, day: 1 };

/**
 * The day field: opens a month (Sunday first) under it. Days before today cannot be chosen; today
 * has a ring and the chosen day is filled, as in the design's calendar.
 */
export function DateField({
  locale,
  label,
  value,
  today,
  onChange,
  hint,
  error,
  labels,
}: {
  locale: Locale;
  label: string;
  value: string | null;
  today: CalendarDay;
  onChange: (value: string) => void;
  hint: string;
  error?: string;
  labels: { previousMonth: string; nextMonth: string };
}): ReactNode {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(firstOfMonth(value ? toDay(value) : today));
  const chosen = value ? toDay(value) : null;
  const narrow = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "narrow" });
  const long = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });
  const arrow =
    "grid size-11 place-items-center rounded-full text-primary hover:bg-secondary disabled:text-ink-disabled focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

  return (
    <div className="relative flex flex-col gap-2">
      <span id={`${id}-label`} className="leading-6 font-bold text-ink">
        {label}
      </span>
      <button
        type="button"
        aria-labelledby={`${id}-label`}
        aria-describedby={noteOf(id, error, hint)}
        aria-expanded={open}
        aria-controls={`${id}-calendar`}
        onClick={() => setOpen(!open)}
        className={`${filterFieldClasses(false)} ${open ? "border-primary! outline-3 outline-primary" : ""} ${error ? "border-danger!" : ""}`}
      >
        <CalendarIcon className="size-5 shrink-0 text-ink-muted" />
        <span className="min-w-0 flex-1 truncate">{value ? fieldDay(locale, value) : ""}</span>
      </button>
      <FieldNote id={id} hint={hint} error={error} />
      {open && (
        <div
          id={`${id}-calendar`}
          className={`z-20 flex w-[288px] flex-col gap-2 rounded-2xl border border-line bg-surface p-4 ${ELEVATION_3}`}
        >
          <div className="flex items-center">
            <button
              type="button"
              aria-label={labels.previousMonth}
              disabled={daysBetween(firstOfMonth(today), month) <= 0}
              onClick={() => setMonth(nextMonth(month, -1))}
              className={arrow}
            >
              <ChevronBackIcon className="size-5" />
            </button>
            <p aria-live="polite" className="flex-1 text-center leading-6 font-bold text-ink">
              {monthTitle(locale, month)}
            </p>
            <button
              type="button"
              aria-label={labels.nextMonth}
              onClick={() => setMonth(nextMonth(month, 1))}
              className={arrow}
            >
              <ChevronBackIcon className="size-5 -scale-x-100 rtl:scale-x-100" />
            </button>
          </div>
          <table className="w-full table-fixed border-separate border-spacing-y-1">
            <thead>
              <tr>
                {Array.from({ length: 7 }, (_, index) => {
                  const weekday = dayAsDate(addDays(A_SUNDAY, index));
                  return (
                    <th key={index} scope="col" className="p-0">
                      <abbr
                        title={long.format(weekday)}
                        className="text-[13px] font-medium text-ink-muted no-underline"
                      >
                        {narrow.format(weekday)}
                      </abbr>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {monthWeeks(month, 0).map((week, index) => (
                <tr key={index}>
                  {week.map((cell, place) => (
                    <td key={place} className="p-0 text-center">
                      {cell && (
                        <DayButton
                          locale={locale}
                          cell={cell}
                          today={sameDay(cell, today)}
                          chosen={chosen !== null && sameDay(cell, chosen)}
                          free={daysBetween(today, cell) >= 0}
                          onDay={(day) => {
                            onChange(toValue(day));
                            setOpen(false);
                          }}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
