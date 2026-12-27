import { useCallback, useRef, useState } from "react";
import { SproutIcon } from "@/shared/components/dashboard-icons";
import { DOMAIN, domainColours, GROWTH_CARDS } from "@/features/parent/utils/growth-cards";
import {
  GROWTH_PERIODS,
  type GrowthPeriod,
  type GrowthStep,
  type GrowthWeek,
} from "@/features/parent/api/growth-api";
import { chartTop, markedPoints, minutesOf } from "@/features/parent/utils/growth-history";
import {
  DateField,
  type DayRange,
  DateRangePicker,
} from "@/features/parent/components/date-range-picker";
import { formatDay } from "@/features/parent/utils/weekly-insights";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { weekNumber } from "@/shared/i18n/weeks";

// Child Growth (FE-10, Figma "Parent Dashboard", section 3), as drawn: one card for Manners, Arabic,
// Stories (the API's Future Skills) and Faith, from the Growth Map (GET /children/:id/growth). The
// "Growth history" chart and each card's bars are the time the child was on that planet, in minutes a
// day, from the day they were added to today. The chip is the level the learning shows. Quran has its
// own tab in the design (Quran progress).
// Week, Month and Year (#174) ask the API for that period: a point a week or a month since the child
// was added (Year: the last 12 months), in days while there are few of them. "From" and "To" show the
// span with the design's "Day one" and "Today", and open its date picker ("Picking dates"): the days
// picked go to the API as from and to. The green line under the chart is the API's narrative.

const SHADOW = "shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
export const CARD = `flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 in-data-[theme=dark]:border-line ${SHADOW}`;

/** The chart's drawing box, as on the design: 1062 wide, gridlines 55 apart (40 on a phone). */
const CHART_WIDTH = 1062;

const PLOT_HEIGHT = 220;

const GRIDLINES = [0, 55, 110, 165, 220];

/** Week, Month, Year: which history the chart shows. */
export function TimeSpan({
  period,
  busy,
  onChoose,
}: {
  period: GrowthPeriod;
  busy: boolean;
  onChoose: (period: GrowthPeriod) => void;
}) {
  const { dict } = useI18n();
  const h = dict.growth.history;
  const item = "rounded-full p-4 text-base leading-6 font-bold";
  return (
    <div
      role="group"
      aria-label={h.span.label}
      aria-busy={busy}
      className="flex gap-1 rounded-full bg-raised px-4 py-2"
    >
      {GROWTH_PERIODS.map((value) => {
        const chosen = value === period;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={chosen}
            onClick={() => onChoose(value)}
            className={
              chosen
                ? `${item} bg-surface text-primary-active ${SHADOW}`
                : `${item} text-ink-muted hover:text-ink`
            }
          >
            {h.span[value]}
          </button>
        );
      })}
    </div>
  );
}

export function GrowthHistory({
  history,
  step,
  createdOn,
  narrative,
  busy,
  picked,
  onPick,
}: {
  history: GrowthWeek[];
  step: GrowthStep;
  createdOn: string | null;
  narrative: string | null;
  busy: boolean;
  /** Whether From and To hold days the parent picked (no "Day one" and "Today" then). */
  picked: boolean;
  onPick: (range: DayRange) => void;
}) {
  const { dict, locale } = useI18n();
  const t = dict.growth;
  const h = t.history;
  const first = history[0];
  const last = history.at(-1);
  const range = { day: dict.datePicker.days, week: h.range, month: h.rangeMonths }[step];
  const caption = { day: h.table.captionDay, week: h.table.caption, month: h.table.captionMonth }[
    step
  ];
  // The field the picker opened from: it hangs under that one on desktop.
  const [picking, setPicking] = useState<"start" | "end">();
  const fields = useRef<HTMLDivElement>(null);
  const closePicker = useCallback(() => {
    setPicking(undefined);
    document.getElementById("growth-from")?.focus();
  }, []);
  const today = new Date().toLocaleDateString("en-CA");
  const month = (day: string, options: Intl.DateTimeFormatOptions) =>
    locale === "en"
      ? new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...options }).format(
          new Date(`${day}T00:00:00Z`),
        )
      : formatDate(locale, new Date(`${day}T00:00:00Z`), { timeZone: "UTC", ...options });
  const weekName = (week: GrowthWeek) =>
    step === "day"
      ? month(week.from, { day: "numeric", month: locale === "en" ? "short" : "long" })
      : step === "month"
        ? month(week.from, { month: locale === "en" ? "short" : "long" })
        : h.week.replace("{week}", formatNumber(locale, weekNumber(week.from)));
  const rowName = (week: GrowthWeek) =>
    step === "day"
      ? formatDay(locale, week.from)
      : step === "month"
        ? month(week.from, { month: "long", year: "numeric" })
        : h.table.weekRow
            .replace("{week}", weekName(week))
            .replace("{day}", formatDay(locale, week.from));
  const lines = GROWTH_CARDS.map((name) => ({ name, minutes: minutesOf(history, name) }));
  const top = chartTop(lines.flatMap(({ minutes }) => minutes));
  // Where week i sits along the chart, from 0 to 1, oldest on the reading side.
  const along = (index: number) => (history.length > 1 ? index / (history.length - 1) : 0);
  const height = (minutes: number) => ((top - minutes) / top) * PLOT_HEIGHT;
  const marked = markedPoints(history.length).flatMap((index) => history[index] ?? []);
  if (!first || !last) return null;

  return (
    <section
      aria-labelledby="growth-history-title"
      aria-busy={busy}
      className={`${CARD} transition-opacity ${busy ? "opacity-60" : ""}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex flex-col gap-1">
          <h3 id="growth-history-title" className="text-lg leading-6 font-bold text-ink">
            {h.title}
          </h3>
          <p className="text-sm leading-5 font-medium text-ink-muted">{h.subtitle}</p>
        </div>
        <ul aria-hidden="true" className="flex flex-wrap gap-x-4 gap-y-2">
          {GROWTH_CARDS.map((name) => (
            <li key={name} className="flex items-center gap-2">
              <span
                className={`size-2.5 shrink-0 rounded-full bg-[var(--growth-fill)] ${DOMAIN}`}
                style={domainColours(name)}
              />
              <span className="text-sm leading-5 font-medium text-ink-muted">
                {t.domains[name]}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div ref={fields} className="relative flex flex-col gap-2">
        <div className="flex flex-col gap-4 sm:flex-row">
          <div className="flex-1">
            <DateField
              id="growth-from"
              label={h.from}
              value={
                // Year can start after the day the child was added
                picked || (createdOn !== null && first.from !== createdOn)
                  ? formatDay(locale, first.from)
                  : h.fromValue.replace("{day}", formatDay(locale, first.from))
              }
              open={picking !== undefined}
              onOpen={() => setPicking("start")}
            />
          </div>
          <div className="flex-1">
            <DateField
              id="growth-to"
              label={h.to}
              value={
                picked
                  ? formatDay(locale, last.to)
                  : h.toValue.replace("{day}", formatDay(locale, last.to))
              }
              open={picking !== undefined}
              onOpen={() => setPicking("end")}
            />
          </div>
        </div>
        {picking && (
          <DateRangePicker
            label={dict.datePicker.pick}
            value={{ from: first.from, to: last.to < today ? last.to : today }}
            // Nothing before the child was added. The API takes a range of up to 366 days, ending
            // today at the latest.
            min={createdOn ?? "2020-01-01"}
            max={today}
            maxDays={366}
            align={picking}
            boundary={fields}
            onClose={closePicker}
            onApply={(next) => {
              closePicker();
              onPick(next);
            }}
          />
        )}
      </div>
      <p className="text-sm leading-5 font-medium text-ink-muted">
        {plural(locale, history.length, range)
          .replace("{from}", formatDay(locale, first.from))
          .replace("{to}", formatDay(locale, last.to))}
      </p>

      {/* The picture; the same numbers are in the table under it for screen readers. */}
      <div aria-hidden="true" data-testid="growth-chart">
        <div className="relative h-40 sm:h-[220px]">
          <svg
            viewBox={`0 0 ${CHART_WIDTH} ${PLOT_HEIGHT}`}
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible rtl:-scale-x-100"
          >
            {GRIDLINES.map((y) => (
              <line
                key={y}
                x1={0}
                x2={CHART_WIDTH}
                y1={y}
                y2={y}
                className="stroke-line"
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {lines.map(({ name, minutes }) => (
              <polyline
                key={name}
                data-domain={name}
                points={minutes
                  .map((value, index) => `${along(index) * CHART_WIDTH},${height(value)}`)
                  .join(" ")}
                className={`stroke-[var(--growth-fill)] ${DOMAIN}`}
                style={domainColours(name)}
                fill="none"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {/* A dot where each line ends */}
          {lines.map(({ name, minutes }) => (
            <span
              key={name}
              className={`absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--growth-fill)] rtl:translate-x-1/2 ${DOMAIN}`}
              style={{
                ...domainColours(name),
                insetInlineStart: `${along(history.length - 1) * 100}%`,
                top: `${(height(minutes.at(-1) ?? 0) / PLOT_HEIGHT) * 100}%`,
              }}
            />
          ))}
        </div>
        <ol className="mt-2 flex justify-between">
          {marked.map((week, index) => (
            <li
              key={week.from}
              className={`text-sm leading-5 font-medium text-ink-muted ${
                marked.length > 5 && index % 2 === 1 ? "max-sm:invisible" : ""
              }`}
            >
              {weekName(week)}
            </li>
          ))}
        </ol>
      </div>

      {narrative && (
        <p className="flex items-start gap-2 rounded-lg bg-success-tint p-3 text-sm leading-[22px] font-medium text-success">
          <SproutIcon className="size-5 shrink-0" />
          <span>{narrative}</span>
        </p>
      )}

      <table className="sr-only">
        <caption>{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{h.table[step]}</th>
            {GROWTH_CARDS.map((name) => (
              <th key={name} scope="col">
                {t.domains[name]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {history.map((week, index) => (
            <tr key={week.from}>
              <th scope="row">{rowName(week)}</th>
              {lines.map(({ name, minutes }) => (
                <td key={name}>{plural(locale, minutes[index] ?? 0, h.table.minutes)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
