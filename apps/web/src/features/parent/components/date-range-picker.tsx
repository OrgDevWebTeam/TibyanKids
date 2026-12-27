import { Button, TextField } from "@tibyan/ui";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { formatDay } from "@/features/parent/utils/weekly-insights";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CalendarIcon, ChevronForwardIcon } from "@/shared/components/dashboard-icons";

// The design's "PD/Date range picker" (Figma "Parent Dashboard", "Weekly Reports · Picking dates"
// and "Child Growth · Picking dates", 383:36590): the month with its arrows, Start and End, the
// month's days from Sunday with the chosen days in violet circles, the period spelled out under
// them, then Cancel and Apply. In the page under the date fields on phones; from 640px up, a
// 336px pop-up under the field it opened from.
// Ola's note: "Pick start, then end; the selected period is spelled out under the grid before
// Apply. RTL mirrors weekday and arrows." With `weekOf` (the weekly report), a day stands for its
// whole week, since the API makes reports by week.

export type DayRange = { from: string; to: string };

type Props = {
  /** The dialog's name for screen readers. */
  label: string;
  value: DayRange;
  /** The first and last days that can be picked (YYYY-MM-DD). */
  min: string;
  max: string;
  /** The week a day stands for; a day without one cannot be picked. */
  weekOf?: (day: string) => DayRange | undefined;
  /** The most days a range may hold (the growth API takes up to 366). */
  maxDays?: number;
  onApply: (range: DayRange) => void;
  onClose: () => void;
  /** Clicks inside it (the date fields) do not close the picker. */
  boundary?: RefObject<HTMLElement | null>;
  /** On desktop, the side it hangs from: under From (start) or under To (end, the default). */
  align?: "start" | "end";
};

const DAY_MS = 24 * 60 * 60 * 1000;

/** Days are read and written in UTC, so a day stays the same day in every time zone. */
const toDate = (day: string) => new Date(`${day}T00:00:00Z`);
const toDay = (date: Date) => date.toISOString().slice(0, 10);
const addDays = (day: string, count: number) =>
  toDay(new Date(toDate(day).getTime() + count * DAY_MS));
const daysBetween = (from: string, to: string) =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY_MS);
const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
function addMonths(month: string, count: number): string {
  const date = toDate(month);
  date.setUTCMonth(date.getUTCMonth() + count);
  return toDay(date);
}

/** A Sunday, to name the weekdays from. */
const A_SUNDAY = "2026-11-01";

export function DateRangePicker({
  label,
  value,
  min,
  max,
  weekOf,
  maxDays,
  onApply,
  onClose,
  boundary,
  align = "end",
}: Props) {
  const { dict, locale } = useI18n();
  const t = dict.datePicker;
  const root = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ from: string; to: string | null }>(value);
  const [month, setMonth] = useState(() => monthOf(value.from));
  const [focusDay, setFocusDay] = useState(value.from);
  // Set by the arrow keys, so focus follows the day they move to (not on every render).
  const moved = useRef(false);

  // Opening moves focus to the first chosen day; Escape and a click outside close it.
  useEffect(() => {
    root.current?.querySelector<HTMLButtonElement>(`[data-day="${value.from}"]`)?.focus();
  }, [value.from]);
  useEffect(() => {
    const away = (event: MouseEvent) => {
      const inside = (boundary?.current ?? root.current)?.contains(event.target as Node);
      if (!inside && !root.current?.contains(event.target as Node)) onClose();
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", escape);
    };
  }, [boundary, onClose]);
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    root.current?.querySelector<HTMLButtonElement>(`[data-day="${focusDay}"]`)?.focus();
  }, [focusDay, month]);

  const allowed = (day: string) => {
    if (day < min || day > max) return false;
    if (weekOf) return weekOf(day) !== undefined;
    // Choosing the end: not before the start, and not past the longest range.
    if (draft.to === null && maxDays && day >= draft.from)
      return daysBetween(draft.from, day) < maxDays;
    return true;
  };

  const pick = (day: string) => {
    setFocusDay(day);
    if (weekOf) {
      const week = weekOf(day);
      if (week) setDraft(week);
    } else if (draft.to !== null || day < draft.from) {
      setDraft({ from: day, to: null });
    } else {
      setDraft({ from: draft.from, to: day });
    }
  };

  const chosen = (day: string) =>
    draft.to === null ? day === draft.from : draft.from <= day && day <= draft.to;

  // The month's days from Sunday: blanks before the 1st.
  const first = toDate(month);
  const blanks = first.getUTCDay();
  const length = daysBetween(month, addMonths(month, 1));
  const cells: (string | null)[] = [
    ...Array.from({ length: blanks }, () => null),
    ...Array.from({ length }, (_, index) => addDays(month, index)),
  ];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, row) =>
    cells.slice(row * 7, row * 7 + 7),
  );

  const weekday = new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en", {
    weekday: "narrow",
    timeZone: "UTC",
  });
  const monthName = new Intl.DateTimeFormat(locale === "ar" ? "ar-u-nu-latn" : "en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(first);

  const canPrevious = monthOf(min) < month;
  const canNext = addMonths(month, 1) <= max;

  const spelled =
    draft.to === null
      ? null
      : (() => {
          const days = daysBetween(draft.from, draft.to) + 1;
          return plural(locale, days % 7 === 0 ? days / 7 : days, days % 7 === 0 ? t.weeks : t.days)
            .replace("{from}", formatDay(locale, draft.from))
            .replace("{to}", formatDay(locale, draft.to));
        })();

  // Arrow keys move a day or a week (mirrored in Arabic), turning the month when they leave it.
  const onGridKey = (event: KeyboardEvent) => {
    const rtl = document.documentElement.dir === "rtl";
    const steps: Record<string, number> = {
      ArrowLeft: rtl ? 1 : -1,
      ArrowRight: rtl ? -1 : 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = addDays(focusDay, step);
    if (next < min || next > max) return;
    moved.current = true;
    setFocusDay(next);
    if (monthOf(next) !== month) setMonth(monthOf(next));
  };

  const turn = (count: number) => {
    const next = addMonths(month, count);
    setMonth(next);
    setFocusDay(next);
  };

  // The day that takes Tab: the focused one when it is in this month, or the month's 1st.
  const tabDay = monthOf(focusDay) === month ? focusDay : month;

  return (
    <div
      ref={root}
      role="dialog"
      aria-label={label}
      className={`z-30 flex w-full flex-col gap-4 rounded-3xl border border-[#eeebf7] bg-surface p-5 shadow-[0_8px_24px_color-mix(in_srgb,var(--tibyan-shadow)_16%,transparent)] in-data-[theme=dark]:border-line sm:absolute ${align === "start" ? "sm:start-0" : "sm:end-0"} sm:top-full sm:mt-2 sm:w-[336px]`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={t.previous}
          disabled={!canPrevious}
          onClick={() => turn(-1)}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary disabled:opacity-40"
        >
          <ChevronForwardIcon className="size-5 shrink-0 rotate-180" />
        </button>
        <p aria-live="polite" className="flex-1 text-center leading-[22px] font-bold text-ink">
          {monthName}
        </p>
        <button
          type="button"
          aria-label={t.next}
          disabled={!canNext}
          onClick={() => turn(1)}
          className="grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary disabled:opacity-40"
        >
          <ChevronForwardIcon />
        </button>
      </div>

      <div className="flex gap-2">
        <div className="flex flex-1 flex-col gap-0.5 rounded-xl border border-primary bg-primary/12 px-3 py-2">
          <span className="text-sm leading-5 font-medium text-ink-muted">{t.start}</span>
          <span className="text-sm leading-5 font-bold whitespace-nowrap text-ink sm:text-base sm:leading-6">
            {formatDay(locale, draft.from)}
          </span>
        </div>
        <div className="flex flex-1 flex-col gap-0.5 rounded-xl border-2 border-primary bg-primary/12 px-3 py-2">
          <span className="text-sm leading-5 font-medium text-ink-muted">{t.end}</span>
          <span className="text-sm leading-5 font-bold whitespace-nowrap text-ink sm:text-base sm:leading-6">
            {draft.to ? formatDay(locale, draft.to) : "—"}
          </span>
        </div>
      </div>

      <table
        role="grid"
        className="w-full border-separate border-spacing-y-1"
        onKeyDown={onGridKey}
      >
        <thead>
          <tr>
            {Array.from({ length: 7 }, (_, index) => (
              <th
                key={index}
                scope="col"
                className="h-5 text-sm leading-5 font-medium text-ink-muted"
              >
                {weekday.format(toDate(addDays(A_SUNDAY, index)))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((row, index) => (
            <tr key={index}>
              {Array.from({ length: 7 }, (_, column) => {
                const day = row[column] ?? null;
                if (!day) return <td key={column} />;
                const on = chosen(day);
                return (
                  <td key={column} className="text-center">
                    <button
                      type="button"
                      data-day={day}
                      tabIndex={day === tabDay ? 0 : -1}
                      disabled={!allowed(day)}
                      aria-pressed={on}
                      aria-label={formatDay(locale, day)}
                      onClick={() => pick(day)}
                      onFocus={() => setFocusDay(day)}
                      className={`mx-auto grid size-10 place-items-center rounded-full disabled:opacity-35 ${
                        on
                          ? "bg-primary/12 text-base leading-6 font-bold text-primary"
                          : "text-sm leading-[22px] font-medium text-ink hover:bg-primary/6"
                      }`}
                    >
                      {Number(day.slice(8))}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <p aria-live="polite" className="min-h-[22px] text-sm leading-[22px] font-medium text-ink">
        {spelled}
      </p>

      <div className="flex items-center justify-end gap-2">
        <Button variant="ghost" onClick={onClose}>
          {t.cancel}
        </Button>
        <Button
          disabled={draft.to === null}
          onClick={() => draft.to && onApply({ from: draft.from, to: draft.to })}
        >
          {t.apply}
        </Button>
      </div>
    </div>
  );
}

/**
 * The design's date field (Weekly report and Child growth): 64px tall, a calendar icon and a violet outline.
 * With `onOpen`, clicking it (or Enter, Space or Arrow down) opens the design's date picker.
 */
export function DateField({
  id,
  label,
  value,
  onOpen,
  open,
}: {
  id: string;
  label: string;
  value: string;
  onOpen?: () => void;
  open?: boolean;
}) {
  return (
    <div className="relative">
      <TextField
        id={id}
        label={label}
        value={value}
        readOnly
        className={`h-16 border-[#9c8eff]! ps-11! in-data-[theme=dark]:border-[#7c5cff]! ${onOpen ? "cursor-pointer" : ""}`}
        aria-haspopup={onOpen ? "dialog" : undefined}
        aria-expanded={onOpen ? Boolean(open) : undefined}
        onClick={onOpen}
        onKeyDown={
          onOpen
            ? (event) => {
                if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
                  event.preventDefault();
                  onOpen();
                }
              }
            : undefined
        }
      />
      <CalendarIcon className="pointer-events-none absolute start-4 bottom-[22px] size-5 text-primary" />
    </div>
  );
}
