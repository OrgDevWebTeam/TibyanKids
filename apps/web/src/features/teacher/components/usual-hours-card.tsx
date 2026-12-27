import { Button } from "@tibyan/ui";
import { useId, useState } from "react";
import { FOCUS_RING } from "@/shared/components/frame-look";
import { fill, formatTime } from "@/shared/utils/session-format";
import type { Weekday } from "@/shared/api/sessions-api";
import { GRID_WEEKDAYS } from "@/features/teacher/utils/teacher-week";
import { type CalendarDay, dayAsDate } from "@/shared/utils/weekly-time";
import {
  FROM_HOURS,
  type UsualHours,
  keepOrder,
  toChoices,
} from "@/features/teacher/utils/usual-hours";
import { formatDate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

// Parts of Availability (Figma "Teacher Dashboard", sections 2 and 2b): the "Your usual hours"
// card, the booked session sheet with its Google Meet link, the cancel question, and the phone's
// day list that takes the grid's place under the tablet size.

const DASH = "–";

const SELECT = `h-15 w-full rounded-control border-2 border-control bg-surface px-4 leading-6 font-medium text-ink hover:border-control-hover focus:border-primary ${FOCUS_RING}`;

/** A weekday's name, as the design's chips write it: "Mon" in English, "الاثنين" in Arabic. */
function chipName(locale: "en" | "ar", day: CalendarDay) {
  const weekday = locale === "ar" ? "long" : "short";
  return formatDate(locale, dayAsDate(day), { timeZone: "UTC", weekday });
}

/**
 * Card · Your usual hours. Open: From, To, the days and Apply to selected days, which sets those
 * days' hours in the grid. Folded (after saving): the hours and days, with Edit hours.
 */
export function UsualHoursCard({
  open,
  usual,
  start,
  days,
  zone,
  onEdit,
  onApply,
}: {
  open: boolean;
  /** What the saved hours show; null before any are saved. */
  usual: UsualHours | null;
  /** The open card's first choice. */
  start: UsualHours;
  /** This week's days, Monday first, for the chips' names. */
  days: CalendarDay[];
  /** "Amman time (GMT+3)" ("عمّان (GMT+3)"). */
  zone: string;
  onEdit: () => void;
  onApply: (usual: UsualHours) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.teacher.availability.usual;
  const id = useId();
  const [from, setFrom] = useState(start.from);
  const [to, setTo] = useState(start.to);
  const [chosen, setChosen] = useState<Weekday[]>(start.days);
  // What the days were before "Same hours every day", to give them back when it is unticked.
  const [before, setBefore] = useState<Weekday[]>(start.days);
  const everyDay = chosen.length === GRID_WEEKDAYS.length;
  const nameOf = (weekday: Weekday) => {
    const day = days[GRID_WEEKDAYS.indexOf(weekday)];
    return day ? chipName(locale, day) : "";
  };
  const hoursText = (range: UsualHours) =>
    `${formatTime(locale, range.from)} – ${formatTime(locale, range.to)}`;

  if (!open && usual) {
    return (
      <section
        aria-labelledby={`${id}-title`}
        className="flex flex-wrap items-start gap-4 rounded-card bg-background p-4 md:p-6"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h2 id={`${id}-title`} className="leading-6 font-bold text-ink">
            {t.title}
          </h2>
          <p className="text-sm leading-[22px] font-medium text-ink-muted">
            {fill(t.note, { zone })}
          </p>
          <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3">
            <div className="flex flex-col gap-1">
              <dt className="text-sm leading-[22px] font-bold text-ink">{t.hours}</dt>
              <dd className="leading-6 font-bold text-ink">{hoursText(usual)}</dd>
            </div>
            <div className="flex flex-col gap-1">
              <dt className="text-sm leading-[22px] font-bold text-ink">{t.days}</dt>
              <dd className="leading-6 font-bold text-ink">
                {usual.days.map(nameOf).join(locale === "ar" ? "، " : ", ")}
              </dd>
            </div>
          </dl>
        </div>
        <Button variant="secondary" onClick={onEdit}>
          {t.edit}
        </Button>
      </section>
    );
  }

  function toggleDay(weekday: Weekday) {
    setChosen((current) =>
      current.includes(weekday)
        ? current.filter((day) => day !== weekday)
        : GRID_WEEKDAYS.filter((day) => day === weekday || current.includes(day)),
    );
  }

  function toggleEveryDay(checked: boolean) {
    if (checked) {
      setBefore(chosen);
      setChosen([...GRID_WEEKDAYS]);
    } else {
      setChosen(before.length < GRID_WEEKDAYS.length ? before : start.days);
    }
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-4 rounded-card bg-background p-4 md:p-6"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-title`} className="leading-6 font-bold text-ink">
          {t.title}
        </h2>
        <p className="text-sm leading-[22px] font-medium text-ink-muted">
          {fill(t.help, { zone })}
        </p>
      </div>
      <div className="flex items-end gap-3">
        <div className="flex w-full max-w-[218px] flex-col gap-2">
          <label htmlFor={`${id}-from`} className="leading-6 font-bold text-ink">
            {t.from}
          </label>
          <select
            id={`${id}-from`}
            value={from}
            onChange={(event) => {
              const next = Number(event.target.value);
              setFrom(next);
              setTo((current) => keepOrder(next, current));
            }}
            className={SELECT}
          >
            {FROM_HOURS.map((minute) => (
              <option key={minute} value={minute}>
                {formatTime(locale, minute)}
              </option>
            ))}
          </select>
        </div>
        <span aria-hidden="true" className="pb-3 text-ink-muted">
          {DASH}
        </span>
        <div className="flex w-full max-w-[218px] flex-col gap-2">
          <label htmlFor={`${id}-to`} className="leading-6 font-bold text-ink">
            {t.to}
          </label>
          <select
            id={`${id}-to`}
            value={to}
            onChange={(event) => setTo(Number(event.target.value))}
            className={SELECT}
          >
            {toChoices(from).map((minute) => (
              <option key={minute} value={minute}>
                {formatTime(locale, minute)}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm leading-[22px] font-bold text-ink">{t.applyTo}</legend>
        <div className="flex flex-wrap gap-2">
          {GRID_WEEKDAYS.map((weekday) => {
            const on = chosen.includes(weekday);
            return (
              <button
                key={weekday}
                type="button"
                aria-pressed={on}
                onClick={() => toggleDay(weekday)}
                className={`grid h-14 min-w-14 place-items-center rounded-full px-4 leading-6 font-bold ${FOCUS_RING} ${
                  on
                    ? "border-2 border-primary bg-secondary text-on-secondary"
                    : "border border-control bg-surface text-ink"
                }`}
              >
                {nameOf(weekday)}
              </button>
            );
          })}
        </div>
      </fieldset>
      <div className="flex flex-col gap-4 md:flex-row md:items-center">
        <label className="flex flex-1 cursor-pointer items-center gap-3 leading-6 font-bold text-ink">
          <input
            type="checkbox"
            checked={everyDay}
            onChange={(event) => toggleEveryDay(event.target.checked)}
            className="size-6 shrink-0 accent-[var(--tibyan-primary)]"
          />
          {t.sameEveryDay}
        </label>
        <Button
          variant="secondary"
          disabled={chosen.length === 0}
          onClick={() => onApply({ from, to, days: chosen })}
        >
          {t.apply}
        </Button>
      </div>
    </section>
  );
}
