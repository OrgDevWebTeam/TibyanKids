import { Button, Skeleton, TextField } from "@tibyan/ui";
import { type CSSProperties, useCallback, useEffect, useState } from "react";
import { PageTitle } from "@/components/page-title";
import {
  BookOpenIcon,
  HeartIcon,
  SparklesIcon,
  ZapIcon,
} from "@/features/dashboard/dashboard-icons";
import { GROWTH_CARDS, GROWTH_COLOURS, growthChip } from "@/features/growth/growth-cards";
import { type GrowthMap, type GrowthWeek, getGrowth } from "@/features/growth/growth-api";
import {
  TOP_LEVEL,
  lastLevelled,
  lineRuns,
  weekNumber,
  weeklyLevels,
} from "@/features/growth/growth-history";
import { formatDay } from "@/features/notifications/weekly-insights";
import { formatNumber, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { useSelectedChild } from "./dashboard-context";

// Child Growth (FE-10, Figma "Parent Dashboard", section 3): one card per growth domain (Manners,
// Arabic, Future skills, Faith), from the Growth Map (GET /children/:id/growth). With the map's
// history (BE-18: the last 8 completed weeks), the "Growth history" chart draws one line per
// domain and each card gets its weekly bars; a week without evidence is a gap or a stub, never a
// low level (FR-GRW-001). Quran has its own tab in the design (Quran progress).
// The API gives weeks only, always the last 8, so "Month" and "Year" wait for it, "From" and "To"
// only show the span, and the design's one-line comment under the chart ("Steady climb since
// Week 44…") has no text from the API yet.

const SHADOW = "shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
const CARD = `flex flex-col gap-4 rounded-card border border-[#eeebf7] bg-surface p-6 dark:border-line ${SHADOW}`;

const ICONS = {
  character: HeartIcon,
  arabic: BookOpenIcon,
  future_skills: ZapIcon,
  faith: SparklesIcon,
} as const;

/** The chart's drawing box, as on the design: 1062 wide, gridlines 55 apart, level 0 to 5. */
const CHART_WIDTH = 1062;
const PLOT_HEIGHT = 165;
const GRIDLINES = [0, 55, 110, 165];

export function Component() {
  const child = useSelectedChild();
  return <ChildGrowth key={child.id} childId={child.id} />;
}

function ChildGrowth({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.growth;
  const child = useSelectedChild();
  const [growth, setGrowth] = useState<ApiResult<GrowthMap>>();

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setGrowth(undefined);
    setGrowth(await getGrowth(session.token, childId));
  }, [childId]);

  useEffect(() => void load(), [load]);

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
        {history.length > 0 && <TimeSpan />}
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
          <Button variant="secondary" onClick={() => void load()}>
            {dict.common.retry}
          </Button>
        </div>
      ) : (
        <>
          {history.length > 0 && <GrowthHistory history={history} />}
          <ul className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
            {GROWTH_CARDS.map((name) => {
              const domain = growth.data.domains.find((item) => item.domain === name);
              const chip = growthChip(domain);
              const Icon = ICONS[name];
              return (
                <li key={name} className={CARD} style={domainColours(name)}>
                  {/* The chip goes under the name when both do not fit on one line. */}
                  <div className="flex flex-wrap items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="grid size-10 shrink-0 place-items-center rounded-xl bg-[var(--growth-tint)] text-[var(--growth-text)]"
                    >
                      <Icon className="size-5" />
                    </span>
                    <h3 className="text-lg leading-6 font-bold text-ink">{t.domains[name]}</h3>
                    <span className="shrink-0 rounded-full bg-[var(--growth-tint)] px-3 py-1 text-sm leading-[14px] font-extrabold text-[var(--growth-text)]">
                      {t.chips[chip]}
                    </span>
                  </div>
                  {history.length > 0 && <WeeklyBars levels={weeklyLevels(history, name)} />}
                  <p className="text-sm leading-[22px] font-medium text-ink">
                    {domain?.nextGoal
                      ? t.nextGoal.replace("{goal}", domain.nextGoal.name[locale])
                      : t.noGoal}
                  </p>
                  <p className="text-sm leading-5 font-medium text-ink-muted">
                    {plural(locale, domain?.evidenceCount ?? 0, t.evidence)}
                  </p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

function domainColours(name: (typeof GROWTH_CARDS)[number]): CSSProperties {
  const colours = GROWTH_COLOURS[name];
  return {
    ["--growth-text" as string]: colours.text,
    ["--growth-tint" as string]: colours.tint,
    ["--growth-fill" as string]: colours.fill,
  };
}

/** Week, Month, Year: the API keeps weeks only, so Week is the one span for now. */
function TimeSpan() {
  const { dict } = useI18n();
  const h = dict.growth.history;
  const item = "rounded-full p-4 text-base leading-6 font-bold";
  return (
    <div
      role="group"
      aria-label={h.span.label}
      className="flex gap-1 rounded-full bg-raised px-4 py-2"
    >
      <button
        type="button"
        aria-pressed="true"
        className={`${item} bg-surface text-primary-active ${SHADOW}`}
      >
        {h.span.week}
      </button>
      {[h.span.month, h.span.year].map((label) => (
        <button
          key={label}
          type="button"
          aria-pressed="false"
          aria-label={h.soon.replace("{span}", label)}
          disabled
          className={`${item} cursor-not-allowed text-ink-muted`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

function GrowthHistory({ history }: { history: GrowthWeek[] }) {
  const { dict, locale } = useI18n();
  const t = dict.growth;
  const h = t.history;
  const first = history[0];
  const last = history.at(-1);
  const weekName = (week: GrowthWeek) =>
    h.week.replace("{week}", formatNumber(locale, weekNumber(week.from)));
  const levels = GROWTH_CARDS.map((name) => ({ name, levels: weeklyLevels(history, name) }));
  // Where week i sits along the chart, from 0 to 1, oldest on the reading side.
  const along = (index: number) => (history.length > 1 ? index / (history.length - 1) : 0);
  const height = (level: number) => ((TOP_LEVEL - level) / TOP_LEVEL) * PLOT_HEIGHT;
  if (!first || !last) return null;

  return (
    <section aria-labelledby="growth-history-title" className={CARD}>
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
                className="size-2.5 shrink-0 rounded-full"
                style={{ background: GROWTH_COLOURS[name].fill }}
              />
              <span className="text-sm leading-5 font-medium text-ink-muted">
                {t.domains[name]}
              </span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="flex-1">
          <TextField
            id="growth-from"
            label={h.from}
            value={formatDay(locale, first.from)}
            readOnly
          />
        </div>
        <div className="flex-1">
          <TextField id="growth-to" label={h.to} value={formatDay(locale, last.to)} readOnly />
        </div>
      </div>
      <p className="text-sm leading-5 font-medium text-ink-muted">
        {plural(locale, history.length, h.range)
          .replace("{from}", formatDay(locale, first.from))
          .replace("{to}", formatDay(locale, last.to))}
      </p>

      {/* The picture; the same numbers are in the table under it for screen readers. */}
      <div aria-hidden="true" data-testid="growth-chart">
        <div className="relative h-[100px] sm:h-[165px]">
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
                    fill="none"
                    stroke={GROWTH_COLOURS[name].fill}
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
                className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full rtl:translate-x-1/2"
                style={{
                  insetInlineStart: `${along(index) * 100}%`,
                  top: `${(height(weeks[index] ?? 0) / PLOT_HEIGHT) * 100}%`,
                  background: GROWTH_COLOURS[name].fill,
                }}
              />
            ));
          })}
        </div>
        <ol className="mt-8 flex justify-between sm:mt-[63px]">
          {history.map((week) => (
            <li key={week.from} className="text-sm leading-5 font-medium text-ink-muted">
              {weekName(week)}
            </li>
          ))}
        </ol>
      </div>

      <table className="sr-only">
        <caption>{h.table.caption}</caption>
        <thead>
          <tr>
            <th scope="col">{h.table.week}</th>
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
              <th scope="row">
                {h.table.weekRow
                  .replace("{week}", weekName(week))
                  .replace("{day}", formatDay(locale, week.from))}
              </th>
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
              ? "h-1 flex-1 rounded-[4px] bg-[var(--growth-tint)] dark:bg-line"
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
