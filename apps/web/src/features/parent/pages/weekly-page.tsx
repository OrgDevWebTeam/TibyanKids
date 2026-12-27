import { Button, Skeleton } from "@tibyan/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { PageTitle } from "@/shared/components/page-title";
import {
  CalendarIcon,
  ChartColumnIcon,
  EyeIcon,
  ListChecksIcon,
  SparklesIcon,
} from "@/shared/components/dashboard-icons";
import { statusBars } from "@/features/parent/utils/child-status";
import { PLANET_BARS } from "@/features/parent/utils/growth-cards";
import type { Words } from "@/shared/api/notifications-api";
import {
  type InsightWeek,
  type WeeklyInsight,
  formatDay,
  getWeeklyInsight,
  listInsightWeeks,
} from "@/features/parent/utils/weekly-insights";
import { formatTemplate, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import type { ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { DomainBars } from "@/features/parent/components/domain-bars";
import {
  getWeekOverview,
  isEmptyWeek,
  type WeekOverview,
  weekDayStates,
} from "@/features/parent/utils/week-overview";
import { DateField, DateRangePicker } from "@/features/parent/components/date-range-picker";
import {
  CARD,
  ReportPending,
  Empty,
  ReportCard,
} from "@/features/parent/components/weekly/report-parts";
import { TaskList, ReviewRow } from "@/features/parent/components/weekly/week-lists";
import { dayCounts, WeekDays } from "@/features/parent/components/weekly/week-days";

// Weekly report (FE-12, BE-12): Figma "Parent Dashboard", section 4 "Weekly Reports", and section
// 10 "States · Weekly report not ready". The chosen child's report for one finished week
// (GET /children/:id/insights/weekly). A week with too little evidence says so in the Summary card and
// draws no conclusion.
//
// The API takes whole weeks only, so "From" picks a day of this week or the last 12
// (…/weekly/history) and "To" follows its week. The page opens on the last finished week's report, or on
// this week while there is none. The Summary card is the report's (#163); the other cards are the week's
// overview (week-overview.ts), so they have this week too (25/12): the XP on
// each planet, the active days, the family tasks done and not done in place of the design's
// Recommended actions, and the teachers' reviews in place of Needs reinforcement.

type Period = { from: string; to: string; current?: boolean };

/** A week's report, null while it has none, and what happened in it. */
type Week = { report: WeeklyInsight | null; overview: WeekOverview };

/** The chosen week; without one, the last finished week's report, or else this week. */
async function loadWeek(token: string, childId: string, period?: Period): Promise<ApiResult<Week>> {
  // The API has no report for a week that is not over
  const report = period?.current
    ? ({ ok: true, data: null } as const)
    : await getWeeklyInsight(token, childId, period && { from: period.from, to: period.to });
  if (!report.ok) return report;
  const overview = await getWeekOverview(token, childId, period ?? report.data ?? undefined);
  if (!overview.ok) return overview;
  return { ok: true, data: { report: report.data, overview: overview.data } };
}

/** The weekly report of the chosen child. */
export function Component() {
  const child = useSelectedChild();
  return <WeeklyReport key={child.id} childId={child.id} />;
}

/** One week of the child, in words and numbers. */
function WeeklyReport({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const [weeks, setWeeks] = useState<InsightWeek[]>([]);
  // The week chosen in "From", once the parent picks one.
  const [period, setPeriod] = useState<Period>();
  const [week, setWeek] = useState<ApiResult<Week>>();
  // While another week loads, the one on screen stays (dimmed) instead of the skeleton, so the
  // page does not flash.
  const [loading, setLoading] = useState(false);
  // Only the answer for the week asked last is shown, when the parent changes week quickly.
  const asked = useRef(0);

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    const call = ++asked.current;
    setLoading(true);
    const result = await loadWeek(session.token, childId, period);
    if (call !== asked.current) return;
    setWeek(result);
    setLoading(false);
  }, [childId, period]);

  useEffect(() => void load(), [load]);

  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    void listInsightWeeks(session.token, childId).then((result) => {
      if (live && result.ok) setWeeks(result.data);
    });
    return () => {
      live = false;
    };
  }, [childId]);

  const [picking, setPicking] = useState(false);
  const fields = useRef<HTMLDivElement>(null);
  // Closing gives focus back to From.
  const closePicker = useCallback(() => {
    setPicking(false);
    document.getElementById("weekly-from")?.focus();
  }, []);

  // The week picked shows at once in From and To, before its report comes.
  const shown: Period | undefined = period ?? (week?.ok ? week.data.overview : week && weeks[0]);

  return (
    <>
      <PageTitle title={t.title} />
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-[32px] leading-10 font-bold text-ink">{t.title}</h2>
          <p className="leading-6 font-medium text-ink-muted">{t.subtitle}</p>
        </div>
        {shown && weeks.length > 0 && (
          <div ref={fields} className="relative flex w-full flex-col gap-2 sm:w-auto">
            <div className="flex gap-4">
              <div className="flex-1 sm:w-[198px] sm:flex-none">
                <DateField
                  id="weekly-from"
                  label={t.from}
                  value={formatDay(locale, shown.from)}
                  open={picking}
                  onOpen={() => setPicking(true)}
                />
              </div>
              <div className="flex-1 sm:w-[198px] sm:flex-none">
                <DateField
                  id="weekly-to"
                  label={t.to}
                  value={formatDay(locale, shown.to)}
                  open={picking}
                  onOpen={() => setPicking(true)}
                />
              </div>
            </div>
            {picking && (
              <DateRangePicker
                label={dict.datePicker.pick}
                value={shown}
                min={weeks.at(-1)!.from}
                max={weeks[0]!.to}
                // Any day picked stands for its whole week: the API makes reports by week.
                weekOf={(day) => weeks.find((item) => item.from <= day && day <= item.to)}
                boundary={fields}
                onClose={closePicker}
                onApply={({ from }) => {
                  closePicker();
                  // The same week asks nothing again.
                  const picked = weeks.find((item) => item.from === from);
                  if (picked && from !== shown.from) setPeriod(picked);
                }}
              />
            )}
            <p className="text-sm leading-5 font-medium text-ink-muted">
              {t.period
                .replace("{from}", formatDay(locale, shown.from))
                .replace("{to}", formatDay(locale, shown.to))}
            </p>
          </div>
        )}
      </div>

      {/* The page clips what is past its end, so a short report makes room for the open calendar. */}
      <div
        aria-busy={loading || undefined}
        className={`flex flex-col gap-6 transition-opacity ${week && loading ? "opacity-60" : ""} ${picking ? "sm:min-h-[560px]" : ""}`}
      >
        {!week ? (
          <div className="flex flex-col gap-6">
            <div className={CARD}>
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-8 w-2/3" />
            </div>
            <div className="grid gap-6 lg:grid-cols-2">
              {[0, 1].map((key) => (
                <div key={key} className={CARD}>
                  <Skeleton className="h-10 w-1/2" />
                  <Skeleton className="h-20 w-full" />
                </div>
              ))}
            </div>
          </div>
        ) : !week.ok ? (
          <div role="alert" className={`${CARD} items-start`}>
            <p className="font-bold text-ink">{t.loadFailed}</p>
            <Button variant="secondary" onClick={() => void load()}>
              {dict.common.retry}
            </Button>
          </div>
        ) : !week.data.report && isEmptyWeek(week.data.overview) ? (
          // Nothing to show (yet): "States · Weekly report not ready" (Osama, 15/12).
          <ReportPending childId={childId} />
        ) : (
          <Report
            key={week.data.overview.from}
            report={week.data.report}
            week={week.data.overview}
            childId={childId}
          />
        )}
      </div>
    </>
  );
}

/** The week's cards. The Summary is the report's; a week without one says so. */
function Report({
  report,
  week,
  childId,
}: {
  report: WeeklyInsight | null;
  week: WeekOverview;
  childId: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const text = (line: Words) => line[locale];
  const headline = report?.summaryTitle ?? report?.message;
  const days = weekDayStates(week);
  // What was suggested to the parents is apart from the child's tasks, and not counted with them
  const tasks = week.tasks.filter((task) => !task.forParent);
  const family = week.tasks.filter((task) => task.forParent);
  const done = tasks.filter((task) => task.done);
  const open = tasks.filter((task) => !task.done);

  return (
    <>
      {/* An older report without a headline has no Summary card. */}
      {(headline ?? !report) && (
        <section className={CARD}>
          <span className="inline-flex w-fit items-center gap-1 rounded-full bg-[rgb(91_46_255/0.12)] px-2.5 py-1 text-xs leading-4 font-bold text-primary">
            <SparklesIcon className="size-4" />
            {t.summary}
          </span>
          <div className="flex flex-col gap-2">
            <h3 className="text-2xl leading-8 font-bold text-ink">
              {headline ? text(headline) : week.current ? t.pendingTitle : t.noReportTitle}
            </h3>
            {!headline && (
              <p className="leading-6 font-medium text-ink-muted">
                {week.current ? t.soFar : t.noReportBody}
              </p>
            )}
            {report?.summary && (
              <p className="leading-6 font-medium text-ink-muted">{text(report.summary)}</p>
            )}
            {report?.summaryTitle && report.message && (
              <p className="leading-6 font-medium text-ink-muted">{text(report.message)}</p>
            )}
          </div>
        </section>
      )}

      {/* Two columns from lg up. Below that the columns melt into one list (display: contents) in
          the design's phone order: Progress, Consistency, Teacher reviews, Family tasks. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <ReportCard icon={ChartColumnIcon} title={t.progress} hint={t.progressHint}>
            <DomainBars bars={statusBars(week.progress, PLANET_BARS)} />
          </ReportCard>
          <ReportCard
            icon={EyeIcon}
            title={t.reviews}
            hint={t.reviewsHint}
            className="order-3 lg:order-none"
          >
            {week.reviews.length === 0 ? (
              <Empty>{t.reviewsEmpty}</Empty>
            ) : (
              <ul className="flex flex-col gap-3">
                {week.reviews.map((review) => (
                  <ReviewRow key={review.id} review={review} childId={childId} />
                ))}
              </ul>
            )}
          </ReportCard>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <ReportCard
            icon={CalendarIcon}
            title={t.consistency}
            hint={dayCounts(locale, t, days)}
            className="order-2 lg:order-none"
          >
            <WeekDays days={days} />
            {/* "A gentle rhythm…" is a conclusion, so a week with limited evidence has none
                (CRS FR-PAR-002: "states limited evidence instead of inventing conclusions"). */}
            {report && report.averageMinutes !== null && report.evidenceStatus !== "limited" && (
              <p className="text-sm leading-5 font-medium text-ink-muted">
                {plural(locale, report.averageMinutes, t.rhythm)}
              </p>
            )}
          </ReportCard>
          <ReportCard
            icon={ListChecksIcon}
            title={t.tasks}
            hint={
              tasks.length > 0
                ? formatTemplate(locale, t.tasksCount, {
                    done: done.length,
                    total: tasks.length,
                  })
                : undefined
            }
            className="order-4 lg:order-none"
          >
            {week.tasks.length === 0 && <Empty>{t.tasksEmpty}</Empty>}
            <TaskList title={t.tasksDone} tasks={done} />
            <TaskList title={t.tasksNotDone} tasks={open} />
            <TaskList title={dict.familyTasks.familyHeading} tasks={family} />
          </ReportCard>
        </div>
      </div>
    </>
  );
}
