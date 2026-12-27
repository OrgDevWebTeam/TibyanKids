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
import type { DayRange } from "@/features/parent/components/date-range-picker";
import { formatDay } from "@/features/parent/utils/weekly-insights";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { weekNumber } from "@/shared/i18n/weeks";
import { HistoryRange, HistoryChart, HistoryTable, PLOT_HEIGHT } from "./history-chart";

const SHADOW = "shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";

export const CARD = `flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 in-data-[theme=dark]:border-line ${SHADOW}`;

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

/** The child's growth over the weeks. */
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

      <HistoryRange
        fields={fields}
        picked={picked}
        createdOn={createdOn}
        first={first}
        picking={picking}
        setPicking={setPicking}
        last={last}
        today={today}
        closePicker={closePicker}
        onPick={onPick}
      />
      <p className="text-sm leading-5 font-medium text-ink-muted">
        {plural(locale, history.length, range)
          .replace("{from}", formatDay(locale, first.from))
          .replace("{to}", formatDay(locale, last.to))}
      </p>

      {/* The picture; the same numbers are in the table under it for screen readers. */}
      <HistoryChart
        lines={lines}
        along={along}
        height={height}
        history={history}
        marked={marked}
        weekName={weekName}
      />

      {narrative && (
        <p className="flex items-start gap-2 rounded-lg bg-success-tint p-3 text-sm leading-[22px] font-medium text-success">
          <SproutIcon className="size-5 shrink-0" />
          <span>{narrative}</span>
        </p>
      )}

      <HistoryTable
        caption={caption}
        step={step}
        history={history}
        rowName={rowName}
        lines={lines}
      />
    </section>
  );
}
