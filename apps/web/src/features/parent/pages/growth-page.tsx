import { Button, LanguagesIcon, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageTitle } from "@/shared/components/page-title";
import { HeartIcon, RocketIcon, SparklesIcon } from "@/shared/components/dashboard-icons";
import {
  DOMAIN,
  domainColours,
  GROWTH_CARDS,
  growthChip,
} from "@/features/parent/utils/growth-cards";
import { type GrowthMap, type GrowthPeriod, getGrowth } from "@/features/parent/api/growth-api";
import { markedPoints, minutesOf } from "@/features/parent/utils/growth-history";
import type { DayRange } from "@/features/parent/components/date-range-picker";
import { plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { CARD, TimeSpan, GrowthHistory } from "@/features/parent/components/growth-history";

// Child Growth (FE-10, Figma "Parent Dashboard", section 3), as drawn: one card for Manners, Arabic,
// Stories (the API's Future Skills) and Faith, from the Growth Map (GET /children/:id/growth). The
// "Growth history" chart and each card's bars are the time the child was on that planet, in minutes a
// day, from the day they were added to today. The chip is the level the learning shows. Quran has its
// own tab in the design (Quran progress).
// Week, Month and Year (#174) ask the API for that period: a point a week or a month since the child
// was added (Year: the last 12 months), in days while there are few of them. "From" and "To" show the
// span with the design's "Day one" and "Today", and open its date picker ("Picking dates"): the days
// picked go to the API as from and to. The green line under the chart is the API's narrative.

const ICONS = {
  character: HeartIcon,
  arabic: LanguagesIcon,
  future_skills: RocketIcon,
  faith: SparklesIcon,
} as const;

/** The growth of the chosen child. */
export function Component() {
  const child = useSelectedChild();
  return <ChildGrowth key={child.id} childId={child.id} />;
}

/** The child's growth in the chosen weeks. */
function ChildGrowth({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.growth;
  const child = useSelectedChild();
  const [growth, setGrowth] = useState<ApiResult<GrowthMap>>();
  const [period, setPeriod] = useState<GrowthPeriod>("week");
  // Days picked in From and To; until then from the day the child was added to today.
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
              step={growth.data.step}
              createdOn={growth.data.createdOn}
              narrative={growth.data.narrative?.[locale] ?? null}
              busy={busy}
              picked={range !== undefined}
              onPick={(next) => {
                setRange(next);
                void load(period, true, next);
              }}
            />
          )}
          <ul className="grid items-start gap-6 sm:grid-cols-2 xl:grid-cols-4">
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
                  {history.length > 0 && <PlanetBars minutes={minutesOf(history, name)} />}
                  <p className="text-sm leading-[22px] font-medium text-ink">
                    {domain?.summary?.[locale] ?? t.noGoal}
                  </p>
                  {domain && domain.counts.length > 0 && (
                    <p className="text-sm leading-5 font-medium text-ink-muted">
                      {domain.counts
                        .map(({ name, count }) => plural(locale, count, t.counts[name]))
                        .join(" · ")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}

/** One bar a point of the history, oldest first, 8 at most: its height is the time on the planet. */
function PlanetBars({ minutes }: { minutes: number[] }) {
  const most = Math.max(...minutes);
  return (
    <div aria-hidden="true" data-testid="weekly-bars" className="flex h-16 items-end gap-1">
      {markedPoints(minutes.length)
        .map((index) => minutes[index] ?? 0)
        .map((value, index) => (
          <span
            key={index}
            data-minutes={value}
            className={
              value === 0
                ? "h-1 flex-1 rounded-[4px] bg-[var(--growth-tint)] in-data-[theme=dark]:bg-line"
                : "flex-1 rounded-[4px] bg-[var(--growth-fill)]"
            }
            style={value === 0 ? undefined : { height: `${Math.max((value / most) * 100, 12)}%` }}
          />
        ))}
    </div>
  );
}
