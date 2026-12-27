import type { Locale } from "@/shared/i18n/config";
import type { Dictionary } from "@/shared/i18n/locale-data";
import { DayButton } from "@/shared/components/month-days";
import { fill, formatTime, monthTitle, pickedDay, shortDay } from "@/shared/utils/session-format";
import { ChevronBackIcon } from "@/shared/components/session-icons";
import {
  addDays,
  type CalendarDay,
  daysBetween,
  firstOfMonth,
  monthWeeks,
  nextMonth,
  sameDay,
} from "@/shared/utils/weekly-time";

export type T = Dictionary["sessions"];

type CalendarProps = {
  t: T;
  locale: Locale;
  today: CalendarDay;
  month: CalendarDay;
  day: CalendarDay;
  start?: number;
  minutes: number;
  /** Whether the day can be chosen. */
  canPick: (day: CalendarDay) => boolean;
  onMonth: (month: CalendarDay) => void;
  onDay: (day: CalendarDay) => void;
};

/**
 * PD/Date range picker (Range: Day): 336px, radius 24px, 20px padding, 16px gap. The month with
 * its arrows (36px, the bubble tint), the chosen date and time, the month's days (40px circles:
 * today ringed, the chosen day filled) and the chosen session. Book: only days with a free time.
 * Pick another time: any day still to come, up to 90 days ahead.
 */
export function Calendar({
  t,
  locale,
  today,
  month,
  day,
  start,
  minutes,
  canPick,
  onMonth,
  onDay,
}: CalendarProps) {
  const tp = t.pick;
  const atFirstMonth = daysBetween(firstOfMonth(today), month) <= 0;
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    addDays({ year: 2026, month: 11, day: 2 }, index),
  );
  const narrow = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "narrow" });
  const long = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });
  const arrow =
    "grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

  return (
    <div className="flex w-full shrink-0 flex-col gap-4 rounded-3xl border border-line bg-surface p-5 lg:w-[336px]">
      <div className="flex items-center">
        <button
          type="button"
          aria-label={tp.previousMonth}
          disabled={atFirstMonth}
          onClick={() => onMonth(nextMonth(month, -1))}
          className={arrow}
        >
          <ChevronBackIcon className="size-5" />
        </button>
        <p aria-live="polite" className="flex-1 text-center leading-[22px] font-bold text-ink">
          {monthTitle(locale, month)}
        </p>
        <button
          type="button"
          aria-label={tp.nextMonth}
          onClick={() => onMonth(nextMonth(month, 1))}
          className={arrow}
        >
          <ChevronBackIcon className="size-5 -scale-x-100 rtl:scale-x-100" />
        </button>
      </div>

      <div className="flex gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-control border border-primary bg-primary/12 px-3 py-2">
          <span className="text-caption font-medium text-ink-muted">{tp.date}</span>
          <span className="leading-6 font-bold text-ink">{pickedDay(locale, day)}</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-control border border-primary bg-primary/12 px-3 py-2">
          <span className="text-caption font-medium text-ink-muted">{tp.time}</span>
          <span className="leading-6 font-bold text-ink">
            {start === undefined ? "—" : formatTime(locale, start)}
          </span>
        </div>
      </div>

      <table className="w-full border-separate border-spacing-y-1">
        <thead>
          <tr>
            {weekdays.map((weekday) => (
              <th key={weekday.day} scope="col" className="p-0">
                <abbr
                  title={long.format(
                    new Date(Date.UTC(weekday.year, weekday.month - 1, weekday.day, 12)),
                  )}
                  className="text-caption font-medium text-ink-muted no-underline"
                >
                  {narrow.format(
                    new Date(Date.UTC(weekday.year, weekday.month - 1, weekday.day, 12)),
                  )}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month).map((week, index) => (
            <tr key={index}>
              {week.map((cell, place) => (
                <td key={place} className="p-0 text-center">
                  {cell && (
                    <DayButton
                      locale={locale}
                      cell={cell}
                      today={sameDay(cell, today)}
                      chosen={sameDay(cell, day)}
                      free={canPick(cell)}
                      onDay={onDay}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <p className="text-sm leading-[22px] font-medium text-ink">
        {start === undefined
          ? tp.noTimes
          : fill(tp.chosen, {
              minutes: String(minutes),
              day: shortDay(locale, day),
              time: formatTime(locale, start),
            })}
      </p>
    </div>
  );
}
