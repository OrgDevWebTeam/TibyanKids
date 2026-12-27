import type { RefObject, Dispatch, SetStateAction } from "react";
import { DOMAIN, domainColours, GROWTH_CARDS } from "@/features/parent/utils/growth-cards";
import type { GrowthStep, GrowthWeek } from "@/features/parent/api/growth-api";
import {
  DateField,
  type DayRange,
  DateRangePicker,
} from "@/features/parent/components/date-range-picker";
import { formatDay } from "@/features/parent/utils/weekly-insights";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

/** The chart's drawing box, as on the design: 1062 wide, gridlines 55 apart (40 on a phone). */
const CHART_WIDTH = 1062;

const GRIDLINES = [0, 55, 110, 165, 220];

type HistoryRangeProps = {
  fields: RefObject<HTMLDivElement | null>;
  picked: boolean;
  createdOn: string | null;
  first: GrowthWeek;
  picking: "start" | "end" | undefined;
  setPicking: Dispatch<SetStateAction<"start" | "end" | undefined>>;
  last: GrowthWeek;
  today: string;
  closePicker: () => void;
  onPick: (range: DayRange) => void;
};

/** The days shown, with the picker. */
export function HistoryRange({
  fields,
  picked,
  createdOn,
  first,
  picking,
  setPicking,
  last,
  today,
  closePicker,
  onPick,
}: HistoryRangeProps) {
  const { dict, locale } = useI18n();
  const t = dict.growth;
  const h = t.history;
  return (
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
  );
}

type HistoryChartProps = {
  lines: { name: "arabic" | "faith" | "character" | "future_skills"; minutes: number[] }[];
  along: (index: number) => number;
  height: (minutes: number) => number;
  history: GrowthWeek[];
  marked: GrowthWeek[];
  weekName: (week: GrowthWeek) => string;
};

/** The lines of the chart. */
export function HistoryChart({
  lines,
  along,
  height,
  history,
  marked,
  weekName,
}: HistoryChartProps) {
  return (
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
  );
}

type HistoryTableProps = {
  caption: string;
  step: GrowthStep;
  history: GrowthWeek[];
  rowName: (week: GrowthWeek) => string;
  lines: { name: "arabic" | "faith" | "character" | "future_skills"; minutes: number[] }[];
};

/** The same numbers as a table, for screen readers. */
export function HistoryTable({ caption, step, history, rowName, lines }: HistoryTableProps) {
  const { dict, locale } = useI18n();
  const t = dict.growth;
  const h = t.history;
  return (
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
  );
}

export const PLOT_HEIGHT = 220;
