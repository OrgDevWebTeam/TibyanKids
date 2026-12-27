import type { Dispatch, SetStateAction, KeyboardEvent } from "react";
import { formatDay } from "@/features/parent/utils/weekly-insights";
import { useI18n } from "@/shared/i18n/locale-data";
import { ChevronForwardIcon } from "@/shared/components/dashboard-icons";

/** A Sunday, to name the weekdays from. */
const A_SUNDAY = "2026-11-01";

type MonthHeaderProps = {
  canPrevious: boolean;
  turn: (count: number) => void;
  monthName: string;
  canNext: boolean;
};

/** The month shown, with its arrows. */
export function MonthHeader({ canPrevious, turn, monthName, canNext }: MonthHeaderProps) {
  const { dict } = useI18n();
  const t = dict.datePicker;
  return (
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
  );
}

type MonthGridProps = {
  onGridKey: (event: KeyboardEvent) => void;
  weekday: Intl.DateTimeFormat;
  weeks: (string | null)[][];
  chosen: (day: string) => boolean;
  tabDay: string;
  allowed: (day: string) => boolean;
  pick: (day: string) => void;
  setFocusDay: Dispatch<SetStateAction<string>>;
};

/** The days of the month. */
export function MonthGrid({
  onGridKey,
  weekday,
  weeks,
  chosen,
  tabDay,
  allowed,
  pick,
  setFocusDay,
}: MonthGridProps) {
  const { locale } = useI18n();
  return (
    <table role="grid" className="w-full border-separate border-spacing-y-1" onKeyDown={onGridKey}>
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
  );
}

/** Days are read and written in UTC, so a day stays the same day in every time zone. */
export const toDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** The day so many days later, as text. */
export const addDays = (day: string, count: number) =>
  toDay(new Date(toDate(day).getTime() + count * DAY_MS));

export const DAY_MS = 24 * 60 * 60 * 1000;

/** A date as the text of its day. */
export const toDay = (date: Date) => date.toISOString().slice(0, 10);
