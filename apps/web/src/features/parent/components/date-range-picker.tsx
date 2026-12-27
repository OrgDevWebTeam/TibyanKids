import { Button, TextField } from "@tibyan/ui";
import { type KeyboardEvent, type RefObject, useEffect, useRef, useState } from "react";
import { formatDay } from "@/features/parent/utils/weekly-insights";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { CalendarIcon } from "@/shared/components/dashboard-icons";
import { MonthHeader, MonthGrid, toDate, addDays, DAY_MS, toDay } from "./range-calendar";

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

/** How many days lie between two days. */
const daysBetween = (from: string, to: string) =>
  Math.round((toDate(to).getTime() - toDate(from).getTime()) / DAY_MS);

/** The first day of the month. */
const monthOf = (day: string) => `${day.slice(0, 7)}-01`;

/** The month so many months later. */
function addMonths(month: string, count: number): string {
  const date = toDate(month);
  date.setUTCMonth(date.getUTCMonth() + count);
  return toDay(date);
}

/** A calendar where two days are chosen. */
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
      <MonthHeader canPrevious={canPrevious} turn={turn} monthName={monthName} canNext={canNext} />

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

      <MonthGrid
        onGridKey={onGridKey}
        weekday={weekday}
        weeks={weeks}
        chosen={chosen}
        tabDay={tabDay}
        allowed={allowed}
        pick={pick}
        setFocusDay={setFocusDay}
      />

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

/** The field that shows the dates and opens the calendar. */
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
