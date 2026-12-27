import { StoryNote } from "@/features/parent/components/task-card";
import moonUrl from "@/assets/dashboard/moon.webp";
import { Button, Skeleton } from "@tibyan/ui";
import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { PageTitle } from "@/shared/components/page-title";
import {
  CalendarIcon,
  ChartColumnIcon,
  CheckIcon,
  EyeIcon,
  ListChecksIcon,
  SparklesIcon,
} from "@/shared/components/dashboard-icons";
import { statusBars } from "@/features/parent/utils/child-status";
import { PLANET_BARS } from "@/features/parent/utils/growth-cards";
import { type Words } from "@/shared/api/notifications-api";
import {
  type InsightWeek,
  type WeeklyInsight,
  formatDay,
  getWeeklyInsight,
  listInsightWeeks,
} from "@/features/parent/utils/weekly-insights";
import { isolate } from "@/shared/utils/session-format";
import { formatDate, formatNumber, formatTemplate, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { useDashboard, useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { CHIP, DomainBars } from "@/features/parent/components/domain-bars";
import { TeacherVoice } from "@/features/parent/components/review-clips";
import { useChildStatus } from "@/features/parent/components/status-card";
import {
  getWeekOverview,
  isEmptyWeek,
  type WeekDayState,
  type WeekOverview,
  type WeekReview,
  type WeekTask,
  weekDayStates,
} from "@/features/parent/utils/week-overview";
import { DateField, DateRangePicker } from "@/features/parent/components/date-range-picker";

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

/** The design's cards: card/radius, the surface, Elevation/1. */
const SHELL =
  "flex flex-col rounded-card bg-surface shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
/** border/subtle at 1px. */
const EDGE = "border border-[#eeebf7] dark:border-line";
const CARD = `${SHELL} ${EDGE} gap-4 p-6`;

/** Icon bubble: 40px, round, the brand at 12% behind a 20px brand icon. */
const BUBBLE =
  "grid size-10 shrink-0 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary";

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

export function Component() {
  const child = useSelectedChild();
  return <WeeklyReport key={child.id} childId={child.id} />;
}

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

const shortDay = { weekday: "short", day: "numeric", month: "short" } as const;

/**
 * The week's tasks that were done, or were not: each with its title, what it says, its day, its subject
 * and the answer.
 */
function TaskList({ title, tasks }: { title: string; tasks: WeekTask[] }) {
  const { dict, locale } = useI18n();
  const id = useId();
  if (tasks.length === 0) return null;
  const says = ({ text }: WeekTask) =>
    locale === "ar" ? (text.ar ?? text.en) : (text.en ?? text.ar);
  return (
    <div className="flex flex-col gap-3">
      <h4 id={id} className="leading-6 font-bold text-ink-muted">
        {title}
      </h4>
      <ul aria-labelledby={id} className="flex flex-col gap-3">
        {tasks.map((task) => (
          <li key={task.id} className="flex items-start gap-3 rounded-2xl bg-raised p-3">
            <span
              aria-hidden="true"
              className={`grid size-6 shrink-0 place-items-center rounded-full text-sm leading-none font-bold ${
                task.done ? "bg-success-tint text-success" : "bg-warning-tint text-warning"
              }`}
            >
              {task.done ? <CheckIcon className="size-4" /> : "–"}
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="leading-6 font-bold text-ink">
                <bdi>{(locale === "ar" && task.title.ar) || task.title.en}</bdi>
              </span>
              {says(task) && (
                <span dir="auto" className="text-start leading-6 font-medium text-ink">
                  {says(task)}
                </span>
              )}
              {task.story && <StoryNote t={dict.familyTasks} locale={locale} story={task.story} />}
              <span className="text-sm leading-5 font-medium text-ink-muted">
                {[
                  formatDate(locale, new Date(task.assignedAt), shortDay),
                  task.forParent && task.done && dict.familyTasks.status.completed,
                  task.domain && dict.growth.domains[task.domain],
                  task.observation && dict.familyTasks.answered[task.observation],
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One review: what was read, or the lesson; who and when; the decision, and what they wrote. */
function ReviewRow({ review, childId }: { review: WeekReview; childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const place =
    review.surah && review.ayah !== null
      ? dict.quranProgress.place
          .replace("{surah}", review.surah[locale])
          .replace("{ayah}", formatNumber(locale, review.ayah))
      : null;
  const title =
    place ?? review.text ?? (review.kind === "session" ? t.reviewLesson : t.reviewReading);
  return (
    <li className="flex items-start gap-3 rounded-2xl bg-raised p-3">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="leading-6 font-bold text-ink">
          <bdi>{title}</bdi>
        </p>
        <p className="text-sm leading-5 font-medium text-ink-muted">
          {dict.quranProgress.arabic.reviewed
            .replace("{teacher}", isolate(review.teacherName ?? dict.quranProgress.teacher))
            .replace("{day}", formatDate(locale, new Date(review.at), shortDay))}
        </p>
        {review.comment && (
          <p className="mt-1 leading-6 font-medium whitespace-pre-line text-ink">
            <bdi>{review.comment}</bdi>
          </p>
        )}
        {review.voice && (
          <div className="mt-2">
            <TeacherVoice
              childId={childId}
              attemptId={review.attemptId ?? null}
              voice={review.voice}
            />
          </div>
        )}
      </div>
      {review.decision && (
        <span
          className={`${CHIP} shrink-0 ${review.decision === "correct" ? "bg-success-tint text-success" : "bg-warning-tint text-warning"}`}
        >
          {dict.quranProgress.arabic.decisions[review.decision]}
        </span>
      )}
    </li>
  );
}

/**
 * "Report pending" (Figma `251:15727`): 640px wide and centred, space/8 inside, space/3 between; the
 * moon (`298:32175`, 140px), the heading and its line, and one dot per day of the last 7 with the
 * active ones filled ("4 of 7 days gathered"), from the child's status. The dots wait for the status and
 * stay out if it fails.
 */
function ReportPending({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const status = useChildStatus(childId);
  // This state has its own planets in the design; the page's come back when it goes.
  const { setPlanets } = useDashboard();
  useEffect(() => {
    setPlanets("weeklyPending");
    return () => setPlanets(undefined);
  }, [setPlanets]);
  return (
    <section
      className={`${SHELL} ${EDGE} mx-auto w-full max-w-[640px] items-center gap-3 p-8 text-center`}
    >
      <img src={moonUrl} alt="" width={140} height={140} className="size-35" />
      <div className="flex flex-col gap-1">
        <h3 className="text-2xl leading-8 font-bold text-ink">{t.pendingTitle}</h3>
        <p className="leading-6 font-medium text-ink-muted">{t.pendingBody}</p>
      </div>
      {status.status === "ready" && (
        <div className="flex flex-col items-center gap-2">
          <span aria-hidden="true" className="flex gap-2">
            {Array.from({ length: status.data.totalDays }, (_, day) => (
              <span
                key={day}
                className={`size-3 rounded-full ${day < status.data.activeDays ? "bg-success-fill" : "bg-line"}`}
              />
            ))}
          </span>
          <span className="text-caption font-medium text-ink-muted">
            {formatTemplate(locale, t.daysGathered, {
              active: status.data.activeDays,
              total: status.data.totalDays,
            })}
          </span>
        </div>
      )}
    </section>
  );
}

/** A card's line when the week has nothing for it. */
function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-2xl bg-raised p-3 leading-6 font-medium text-ink-muted">{children}</p>
  );
}

/** A card of the report: its icon bubble, its title (H5) and hint (Caption), then its lines. */
function ReportCard({
  icon: Icon,
  title,
  hint,
  className = "",
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
  /** Its place in the phone's one-column order. */
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={`${CARD} ${className}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={BUBBLE}>
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col">
          <h3 id={id} className="text-lg leading-6 font-bold text-ink">
            {title}
          </h3>
          {hint && <p className="text-sm leading-5 font-medium text-ink-muted">{hint}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

type WeeklyWords = ReturnType<typeof useI18n>["dict"]["weekly"];

type DayState = { date: string; state: WeekDayState };

/** "5 active days · 2 rest days" ("5 أيام نشطة · يوما راحة"). */
function dayCounts(locale: ReturnType<typeof useI18n>["locale"], t: WeeklyWords, days: DayState[]) {
  const count = (state: WeekDayState) => days.filter((day) => day.state === state).length;
  return `${plural(locale, count("active"), t.activeDays)} · ${plural(locale, count("rest"), t.restDays)}`;
}

/**
 * The week's days, Monday first: a 36px circle each, a check on success/tint when the child
 * learned that day, a dash on secondary for a rest day, a fainter one for a day to come, and the day's short name
 * below.
 */
function WeekDays({ days }: { days: DayState[] }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  return (
    <ol className="flex flex-wrap gap-2">
      {days.map((day) => {
        const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
        // Read as "Sun, active" ("أحد، نشط"): the circle says it only by its look.
        const state = `${locale === "ar" ? "، " : ", "}${
          { active: t.dayActive, rest: t.dayRest, upcoming: t.dayUpcoming }[day.state]
        }`;
        return (
          <li key={day.date} className="flex w-9 flex-col items-center gap-2.5">
            <span
              aria-hidden="true"
              className={[
                "grid size-9 place-items-center rounded-full text-sm leading-5 font-bold",
                day.state === "active" && "bg-success-tint text-success",
                day.state === "rest" && "bg-secondary text-primary",
                day.state === "upcoming" && "bg-raised text-ink-muted opacity-60",
              ]
                .filter(Boolean)
                .join(" ")}
            >
              {day.state === "active" ? <CheckIcon className="size-4" /> : "–"}
            </span>
            <span className="text-[13px] leading-4 font-medium text-ink-muted">
              {t.days[weekday]}
              <span className="sr-only">{state}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
