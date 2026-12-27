import { type ReactNode, useId, useState } from "react";
import type { Locale } from "@/shared/i18n/config";
import { formatDate } from "@/shared/i18n/format";
import { ELEVATION_3, filterFieldClasses } from "@/shared/components/filter-select";
import { DayButton } from "@/shared/components/month-days";
import { monthTitle } from "@/shared/utils/session-format";
import { CalendarIcon, CloseIcon } from "@/shared/components/dashboard-icons";
import { ChevronBackIcon } from "@/shared/components/session-icons";
import {
  type CalendarDay,
  addDays,
  dayAsDate,
  daysBetween,
  firstOfMonth,
  monthWeeks,
  nextMonth,
  sameDay,
} from "@/shared/utils/weekly-time";
import { FieldNote, noteOf } from "./form-parts";

export const toDay = (value: string): CalendarDay => {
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

type MonthLabels = { previousMonth: string; nextMonth: string };

/**
 * A month (Sunday first). Days before today cannot be chosen; today has a ring and each chosen day
 * is filled, as in the design's calendar.
 */
function MonthCalendar({
  locale,
  today,
  chosen,
  onDay,
  labels,
}: {
  locale: Locale;
  today: CalendarDay;
  chosen: readonly string[];
  onDay: (value: string) => void;
  labels: MonthLabels;
}) {
  const [month, setMonth] = useState(() => {
    const next = chosen.map(toDay).find((day) => daysBetween(today, day) >= 0);
    return firstOfMonth(next ?? today);
  });
  const narrow = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "narrow" });
  const long = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });
  const arrow =
    "grid size-11 place-items-center rounded-full text-primary hover:bg-secondary disabled:text-ink-disabled focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";
  return (
    <>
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
                      chosen={chosen.includes(toValue(cell))}
                      free={daysBetween(today, cell) >= 0}
                      onDay={(day) => onDay(toValue(day))}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** The day field: opens a month under it, and closes once a day is chosen. */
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
  hint?: string;
  error?: string;
  labels: MonthLabels;
}): ReactNode {
  const id = useId();
  const [open, setOpen] = useState(false);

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
          <MonthCalendar
            locale={locale}
            today={today}
            chosen={value ? [value] : []}
            onDay={(day) => {
              onChange(day);
              setOpen(false);
            }}
            labels={labels}
          />
        </div>
      )}
    </div>
  );
}

/**
 * One day or several: the month stays open, each press adds a day or takes it away, and the chosen
 * days are listed beside it, each with a button to take it away.
 */
export function DaysField({
  locale,
  label,
  values,
  most,
  today,
  onChange,
  hint,
  error,
  labels,
}: {
  locale: Locale;
  label: string;
  values: readonly string[];
  /** No more days can be added after this many. */
  most: number;
  today: CalendarDay;
  onChange: (values: string[]) => void;
  hint: string;
  error?: string;
  labels: MonthLabels & { noDays: string; removeDay: string };
}) {
  const id = useId();
  const remove = (day: string) => onChange(values.filter((other) => other !== day));
  function press(day: string) {
    if (values.includes(day)) remove(day);
    else if (values.length < most) onChange([...values, day].sort());
  }
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={noteOf(id, error, hint)}
      className="grid items-start gap-4 md:grid-cols-[288px_minmax(0,1fr)] md:gap-6"
    >
      <div
        className={`flex w-full max-w-[288px] flex-col gap-2 rounded-2xl border bg-surface p-4 ${error ? "border-danger" : "border-line"}`}
      >
        <MonthCalendar
          locale={locale}
          today={today}
          chosen={values}
          onDay={press}
          labels={labels}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <span id={`${id}-label`} className="leading-6 font-bold text-ink">
          {label}
        </span>
        <FieldNote id={id} hint={hint} error={error} />
        {values.length === 0 ? (
          <p className="mt-1 rounded-card border border-dashed border-control p-4 text-sm leading-6 font-medium text-ink-muted">
            {labels.noDays}
          </p>
        ) : (
          <ul className="mt-1 flex flex-wrap gap-2">
            {values.map((day) => (
              <li
                key={day}
                className="flex items-center rounded-full bg-secondary ps-4 text-sm leading-6 font-bold text-on-secondary"
              >
                {fieldDay(locale, day)}
                <button
                  type="button"
                  aria-label={labels.removeDay.replace("{day}", fieldDay(locale, day))}
                  onClick={() => remove(day)}
                  className="grid size-11 place-items-center rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus"
                >
                  <CloseIcon className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
