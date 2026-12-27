import { Button } from "@tibyan/ui";
import { useId, useState } from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import { ChoiceChip } from "./choice-chip";
import { type FamilyTeacher } from "@/shared/utils/family-sessions";
import { ELEVATION_3 } from "@/shared/components/filter-select";
import { DayButton } from "@/shared/components/month-days";
import { fill, formatTime, monthTitle, shortDay } from "@/shared/utils/session-format";
import { ChevronBackIcon } from "@/shared/components/session-icons";
import { partsOfDay, type TeacherFilter, timesOfAny } from "@/features/parent/utils/teacher-filter";
import {
  addDays,
  type CalendarDay,
  daysBetween,
  firstOfMonth,
  monthWeeks,
  nextMonth,
  sameDay,
} from "@/shared/utils/weekly-time";

type When = Pick<TeacherFilter, "day" | "start">;

type Props = {
  id: string;
  /** The teachers whose free times are offered: those the other filters leave. */
  teachers: FamilyTeacher[];
  minutes: number;
  now: Date;
  today: CalendarDay;
  value: When;
  /** Every choice, at once: the field and the count follow it. */
  onChange: (when: When) => void;
  onClose: () => void;
};

/** "Thu 10 Dec · 5:00 PM", or the day alone; undefined without a day. */
export function useWhenText() {
  const { dict, locale } = useI18n();
  return ({ day, start }: When): string | undefined => {
    if (!day) return undefined;
    if (start === null) return shortDay(locale, day);
    return fill(dict.sessions.book.filterBy.dayAndTime, {
      day: shortDay(locale, day),
      time: formatTime(locale, start),
    });
  };
}

const ARROW =
  "grid size-9 shrink-0 place-items-center rounded-full bg-primary/12 text-primary disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/** A Sunday, to name the weekdays from: the filter's weeks start on Sunday. */
const A_SUNDAY: CalendarDay = { year: 2026, month: 11, day: 1 };

/**
 * Date time picker (PD/Filter): pick a day, then a time, if one matters. The two steps (12px radius,
 * primary at 12%), the month beside the day's free times in three parts, then what is chosen with
 * Clear and Apply, which closes it. 720px on a wide screen; on phones one under the other, without
 * the two buttons, as designed.
 */
export function DateTimePicker({
  id,
  teachers,
  minutes,
  now,
  today,
  value,
  onChange,
  onClose,
}: Props) {
  const { dict, locale } = useI18n();
  const t = dict.sessions.book.filterBy;
  const tp = dict.sessions.pick;
  const timesName = useId();
  const whenText = useWhenText();
  const { day, start } = value;
  const [month, setMonth] = useState(firstOfMonth(day ?? today));

  const times = day ? timesOfAny(teachers, day, now) : [];
  const parts = partsOfDay(times);
  const narrow = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "narrow" });
  const long = new Intl.DateTimeFormat(locale, { timeZone: "UTC", weekday: "long" });

  return (
    <div
      id={id}
      className={`flex w-full flex-col gap-4 rounded-button max-lg:shadow-none lg:ms-auto lg:w-[720px] lg:border lg:border-line lg:bg-surface lg:p-5 ${ELEVATION_3}`}
    >
      <div className="flex gap-2">
        <Step label={t.pickDay} value={day ? shortDay(locale, day) : "—"} />
        <Step label={t.pickTime} value={start === null ? "—" : formatTime(locale, start)} />
      </div>

      <div className="flex flex-col gap-6 sm:flex-row">
        <div className="flex shrink-0 flex-col gap-2 sm:w-[308px]">
          <div className="flex items-center">
            <button
              type="button"
              aria-label={tp.previousMonth}
              disabled={daysBetween(firstOfMonth(today), month) <= 0}
              onClick={() => setMonth(nextMonth(month, -1))}
              className={ARROW}
            >
              <ChevronBackIcon className="size-5" />
            </button>
            <p aria-live="polite" className="flex-1 text-center leading-6 font-bold text-ink">
              {monthTitle(locale, month)}
            </p>
            <button
              type="button"
              aria-label={tp.nextMonth}
              onClick={() => setMonth(nextMonth(month, 1))}
              className={ARROW}
            >
              <ChevronBackIcon className="size-5 -scale-x-100 rtl:scale-x-100" />
            </button>
          </div>
          <table className="w-full table-fixed border-separate border-spacing-y-1">
            <thead>
              <tr>
                {Array.from({ length: 7 }, (_, index) => {
                  const { year, month: at, day: date } = addDays(A_SUNDAY, index);
                  const weekday = new Date(Date.UTC(year, at - 1, date, 12));
                  return (
                    <th key={index} scope="col" className="p-0">
                      <abbr
                        title={long.format(weekday)}
                        className="text-caption font-medium text-ink-muted no-underline"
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
                          chosen={day !== null && sameDay(cell, day)}
                          free={timesOfAny(teachers, cell, now).length > 0}
                          onDay={(next) => onChange({ day: next, start: null })}
                        />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-3 border-line max-sm:border-t max-sm:pt-4 sm:border-s sm:ps-5">
          {day ? (
            <>
              <div>
                <p className="leading-6 font-bold text-ink">
                  {fill(t.freeTimes, { day: shortDay(locale, day) })}
                </p>
                <p className="text-sm leading-[22px] font-medium text-ink-muted">
                  {fill(t.length, { minutes: String(minutes) })}
                </p>
              </div>
              {times.length === 0 && (
                <p className="text-sm leading-[22px] font-medium text-ink-muted">{tp.noTimes}</p>
              )}
              {(["morning", "afternoon", "evening"] as const).map(
                (part) =>
                  parts[part].length > 0 && (
                    <fieldset key={part}>
                      <legend className="mb-2 text-sm leading-5 font-bold text-ink-muted">
                        {t[part]}
                      </legend>
                      <div className="flex flex-wrap gap-2">
                        {parts[part].map((time) => (
                          <ChoiceChip
                            key={time}
                            name={timesName}
                            label={formatTime(locale, time)}
                            checked={time === start}
                            onChange={() => onChange({ day, start: time })}
                          />
                        ))}
                      </div>
                    </fieldset>
                  ),
              )}
            </>
          ) : (
            <p className="text-sm leading-[22px] font-medium text-ink-muted">{t.hint}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <p aria-live="polite" className="flex-1 text-sm leading-[22px] font-medium text-ink">
          {whenText({ day, start })}
        </p>
        <div className="hidden gap-2 sm:flex">
          <Button
            variant="ghost"
            onClick={() => {
              onChange({ day: null, start: null });
              onClose();
            }}
          >
            {t.clear}
          </Button>
          <Button disabled={!day} onClick={onClose}>
            {t.apply}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Step: 12px radius, 1px primary border on primary at 12%. */
function Step({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-control border border-primary bg-primary/12 px-3 py-2">
      <span className="text-caption font-medium text-ink-muted">{label}</span>
      <span className="leading-6 font-bold text-ink">{value}</span>
    </div>
  );
}
