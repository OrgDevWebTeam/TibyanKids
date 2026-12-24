import { Button, LanguagesIcon, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageTitle } from "@/components/page-title";
import {
  HeartIcon,
  RocketIcon,
  SparklesIcon,
  SproutIcon,
} from "@/features/dashboard/dashboard-icons";
import { DOMAIN, domainColours, GROWTH_CARDS, growthChip } from "@/features/growth/growth-cards";
import {
  EVIDENCE_SOURCES,
  GROWTH_PERIODS,
  type GrowthMap,
  type GrowthPeriod,
  type GrowthWeek,
  getGrowth,
} from "@/features/growth/growth-api";
import { TOP_LEVEL, lastLevelled, lineRuns, weeklyLevels } from "@/features/growth/growth-history";
import { DateField, type DayRange, DateRangePicker } from "./date-range-picker";
import { formatDay } from "@/features/notifications/weekly-insights";
import { formatDate, formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { weekNumber } from "@/i18n/weeks";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { useSelectedChild } from "./dashboard-context";
import { PlanetProgressList, usePlanetSteps } from "./planet-progress-list";

// Child Growth (FE-10, Figma "Parent Dashboard", section 3): one card per growth domain (Character,
// Arabic, Future Skills, Faith), from the Growth Map (GET /children/:id/growth). The names are the
// CRS's (FR-GRW-001), not the design's "Manners" and "Stories" (Osama, 15/12). With the map's
// history (BE-18: the last 8 completed weeks), the "Growth history" chart draws one line per
// domain and each card gets its weekly bars; a week without evidence is a gap or a stub, never a
// low level (FR-GRW-001). Quran has its own tab in the design (Quran progress).
// Week, Month and Year (#174) ask the API for that period: the last 8 completed weeks, or one
// point a month for the last 6 or 12 completed months. Only the history changes: the cards' chips
// and goals are today's map. "From" and "To" show the span with the design's "Day one" and "Today",
// and open its date picker ("Picking dates"): the days picked go to the API as from and to, in
// points of the chosen period. "One report from day one to today" sits above them, as drawn
// (Osama, 14/12). The green line under the chart is the API's narrative. The last card is the child's
// progress on the learning planets (Osama, 24/12; not in the design).

const SHADOW = "shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
const CARD = `flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 in-data-[theme=dark]:border-line ${SHADOW}`;

const ICONS = {
  character: HeartIcon,
  arabic: LanguagesIcon,
  future_skills: RocketIcon,
  faith: SparklesIcon,
} as const;

/** The chart's drawing box, as on the design: 1062 wide, gridlines 55 apart (40 on a phone). */
const CHART_WIDTH = 1062;
const PLOT_HEIGHT = 220;
const GRIDLINES = [0, 55, 110, 165, 220];

export function Component() {
  const child = useSelectedChild();
  return <ChildGrowth key={child.id} childId={child.id} />;
}

function ChildGrowth({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.growth;
  const child = useSelectedChild();
  const [growth, setGrowth] = useState<ApiResult<GrowthMap>>();
  const [period, setPeriod] = useState<GrowthPeriod>("week");
  // Days picked in From and To; until then the API's last completed weeks or months.
  const [range, setRange] = useState<DayRange>();
  const [busy, setBusy] = useState(false);
  // Only the latest request may land: a quick Week → Month → Year ends on Year.
  const request = useRef(0);

  const load = useCallback(
    async (wanted: GrowthPeriod, keep = false, span?: DayRange) => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      const mine = ++request.current;
      if (keep) setBusy(true);
      else setGrowth(undefined);
      const result = await getGrowth(session.token, childId, wanted, span);
      if (mine !== request.current) return;
      setBusy(false);
      setGrowth(result);
    },
    [childId],
  );

  useEffect(() => void load("week"), [load]);

  const choose = (next: GrowthPeriod) => {
    if (next === period) return;
    setPeriod(next);
    void load(next, true, range);
  };

  const forms = { female: t.subtitleHer, male: t.subtitleHim } as const;
  const subtitle = (child.gender ? forms[child.gender] : t.subtitle).replace("{name}", child.name);
  const history = growth?.ok ? growth.data.history : [];

  return (
    <>
      <PageTitle title={t.title} />
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-[32px] leading-10 font-bold text-ink">{t.title}</h2>
          <p className="leading-6 font-medium text-ink-muted">{subtitle}</p>
        </div>
        {history.length > 0 && <TimeSpan period={period} busy={busy} onChoose={choose} />}
      </div>

      {!growth ? (
        <ul aria-busy="true" className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
          {GROWTH_CARDS.map((domain) => (
            <li key={domain} className={CARD}>
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="h-16 w-full" />
            </li>
          ))}
        </ul>
      ) : !growth.ok ? (
        <div role="alert" className={`${CARD} items-start`}>
          <p className="font-bold text-ink">{t.loadFailed}</p>
          <Button variant="secondary" onClick={() => void load(period, false, range)}>
            {dict.common.retry}
          </Button>
        </div>
      ) : (
        <>
          {history.length > 0 && (
            <GrowthHistory
              history={history}
              period={growth.data.period}
              narrative={growth.data.narrative?.[locale] ?? null}
              busy={busy}
              picked={range !== undefined}
              onPick={(next) => {
                setRange(next);
                void load(period, true, next);
              }}
            />
          )}
          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {GROWTH_CARDS.map((name) => {
              const domain = growth.data.domains.find((item) => item.domain === name);
              const chip = growthChip(domain);
              const Icon = ICONS[name];
              return (
                <li key={name} className={`${CARD} ${DOMAIN}`} style={domainColours(name)}>
                  {/* The chip goes under the name when both do not fit on one line. */}
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--growth-tint)] text-[var(--growth-text)] in-data-[theme=dark]:text-[var(--growth-fill)]"
                    >
                      <Icon className="size-5" />
                    </span>
                    <h3 className="text-lg leading-6 font-bold text-ink">{t.domains[name]}</h3>
                    <span className="shrink-0 rounded-full bg-[var(--growth-tint)] px-3 py-1 text-sm leading-[14px] font-extrabold text-[var(--growth-text)]">
                      {t.chips[chip]}
                    </span>
                  </div>
                  {history.length > 0 && <WeeklyBars levels={weeklyLevels(history, name)} />}
                  {/* The design's lines, once the API sends them; until then the goal and total. */}
                  <p className="text-sm leading-[22px] font-medium text-ink">
                    {domain?.summary
                      ? domain.summary[locale]
                      : domain?.nextGoal
                        ? t.nextGoal.replace("{goal}", domain.nextGoal.name[locale])
                        : t.noGoal}
                  </p>
                  <p className="text-sm leading-5 font-medium text-ink-muted">
                    {domain?.evidenceBySource
                      ? EVIDENCE_SOURCES.flatMap((source) => {
                          const count = domain.evidenceBySource?.[source];
                          return count ? [plural(locale, count, t.sources[source])] : [];
                        }).join(" · ")
                      : domain?.evidenceCount
                        ? plural(locale, domain.evidenceCount, t.evidence)
                        : // Intl's English rules never pick "zero", so none is said in words here.
                          t.evidence.zero}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
      <PlanetsCard childId={childId} />
    </>
  );
}

/** The child's progress on the learning planets, as on the dashboard. */
function PlanetsCard({ childId }: { childId: string }) {
  const { dict } = useI18n();
  const t = dict.dashboard.planetProgress;
  const steps = usePlanetSteps(childId);
  return (
    <section aria-labelledby="planets-progress" className={CARD}>
      <div className="flex flex-col gap-1">
        <h3 id="planets-progress" className="text-lg leading-6 font-bold text-ink">
          {t.title}
        </h3>
        <p className="text-sm leading-5 font-medium text-ink-muted">{t.hint}</p>
      </div>
      <PlanetProgressList steps={steps} />
    </section>
  );
}

/** Week, Month, Year: which history the chart shows. */
function TimeSpan({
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

function GrowthHistory({
  history,
  period,
  narrative,
  busy,
  picked,
  onPick,
}: {
  history: GrowthWeek[];
  period: GrowthPeriod;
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
  // Week has a point a week; Month and Year a point a month.
  const monthly = period !== "week";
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
    monthly
      ? month(week.from, { month: locale === "en" ? "short" : "long" })
      : h.week.replace("{week}", formatNumber(locale, weekNumber(week.from)));
  const rowName = (week: GrowthWeek) =>
    monthly
      ? month(week.from, { month: "long", year: "numeric" })
      : h.table.weekRow
          .replace("{week}", weekName(week))
          .replace("{day}", formatDay(locale, week.from));
  const levels = GROWTH_CARDS.map((name) => ({ name, levels: weeklyLevels(history, name) }));
  // Where week i sits along the chart, from 0 to 1, oldest on the reading side.
  const along = (index: number) => (history.length > 1 ? index / (history.length - 1) : 0);
  const height = (level: number) => ((TOP_LEVEL - level) / TOP_LEVEL) * PLOT_HEIGHT;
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
                picked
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
            // The API takes a range of up to 366 days, ending today at the latest.
            min="2020-01-01"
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
        {plural(locale, history.length, monthly ? h.rangeMonths : h.range)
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
            {levels.map(({ name, levels: weeks }) =>
              lineRuns(weeks)
                .filter((run) => run.length > 1)
                .map((run) => (
                  <polyline
                    key={`${name}-${run[0]}`}
                    data-domain={name}
                    points={run
                      .map((index) => `${along(index) * CHART_WIDTH},${height(weeks[index] ?? 0)}`)
                      .join(" ")}
                    className={`stroke-[var(--growth-fill)] ${DOMAIN}`}
                    style={domainColours(name)}
                    fill="none"
                    strokeWidth={3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )),
            )}
          </svg>
          {/* A dot where each line ends, and for a week standing alone between gaps. */}
          {levels.flatMap(({ name, levels: weeks }) => {
            const end = lastLevelled(weeks);
            const alone = lineRuns(weeks).flatMap((run) => (run.length === 1 ? run : []));
            const dots = [...new Set([...alone, ...(end >= 0 ? [end] : [])])];
            return dots.map((index) => (
              <span
                key={`${name}-dot-${index}`}
                className={`absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--growth-fill)] rtl:translate-x-1/2 ${DOMAIN}`}
                style={{
                  ...domainColours(name),
                  insetInlineStart: `${along(index) * 100}%`,
                  top: `${(height(weeks[index] ?? 0) / PLOT_HEIGHT) * 100}%`,
                }}
              />
            ));
          })}
        </div>
        <ol className="mt-2 flex justify-between">
          {history.map((week, index) => (
            <li
              key={week.from}
              className={`text-sm leading-5 font-medium text-ink-muted ${
                history.length > 8 && index % 2 === 1 ? "max-sm:invisible" : ""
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
        <caption>{monthly ? h.table.captionMonth : h.table.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{monthly ? h.table.month : h.table.week}</th>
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
              {levels.map(({ name, levels: weeks }) => {
                const level = weeks[index] ?? null;
                return (
                  <td key={name}>
                    {level === null
                      ? t.chips.notAssessed
                      : h.table.level
                          .replace("{stage}", t.chips[growthChip({ status: "assessed", level })])
                          .replace("{level}", formatNumber(locale, level))}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** One bar a week, oldest first: its height is the week's level; a week without one is a stub. */
function WeeklyBars({ levels }: { levels: (number | null)[] }) {
  return (
    <div aria-hidden="true" data-testid="weekly-bars" className="flex h-16 items-end gap-1">
      {levels.map((level, index) => (
        <span
          key={index}
          data-level={level ?? "none"}
          className={
            level === null
              ? "h-1 flex-1 rounded-[4px] bg-[var(--growth-tint)] in-data-[theme=dark]:bg-line"
              : "flex-1 rounded-[4px] bg-[var(--growth-fill)]"
          }
          style={
            level === null ? undefined : { height: `${Math.max((level / TOP_LEVEL) * 100, 6)}%` }
          }
        />
      ))}
    </div>
  );
}
