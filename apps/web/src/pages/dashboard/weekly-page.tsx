import moonUrl from "@/assets/dashboard/planet-moon.webp";
import { Button, Skeleton, TextField } from "@tibyan/ui";
import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { PageTitle } from "@/components/page-title";
import {
  CalendarIcon,
  ChartColumnIcon,
  CheckIcon,
  CircleAlertIcon,
  RocketIcon,
  SparklesIcon,
  TargetIcon,
} from "@/features/dashboard/dashboard-icons";
import { statusBars } from "@/features/growth/child-status";
import { type Words } from "@/features/notifications/notifications-api";
import {
  type AddTaskResult,
  type DayActivity,
  type InsightWeek,
  type RecommendedAction as RecommendedActionData,
  type WeeklyInsight,
  addRecommendedTask,
  formatDay,
  getWeeklyInsight,
  listInsightWeeks,
} from "@/features/notifications/weekly-insights";
import { isolate } from "@/features/sessions/session-format";
import { formatTemplate, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { useDashboard, useSelectedChild } from "./dashboard-context";
import { DomainBars } from "./domain-bars";
import { useChildStatus } from "./status-card";

// Weekly report (FE-12, BE-12): Figma "Parent Dashboard", section 4 "Weekly Reports", and section
// 10 "States · Weekly report not ready". The chosen child's report for one finished week
// (GET /children/:id/insights/weekly): its progress, consistency, what needs reinforcement and
// what to do together, as the API writes them (facts only). A week with too little evidence says
// so in the Summary card and draws no conclusion.
//
// The API takes whole weeks only, so "From" picks a day of the last 12 weeks (…/weekly/history) and
// "To" follows its week. The Summary card has the week in a few words and a sentence about the child (#163),
// Consistency the week's seven days (#169), and each recommended activity can be added to the
// family tasks (#163). Progress has a bar per domain with its change from the week before (#175);
// an older report without them shows the API's lines. Consistency says about how many minutes a
// day, and each activity its minutes and domain ("5 min · Arabic"), from #173. Every card always
// shows, empty until the API has something for it (Osama, 15/12).

/** The design's cards: card/radius, the surface, Elevation/1. */
const SHELL =
  "flex flex-col rounded-card bg-surface shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]";
/** border/subtle at 1px. */
const EDGE = "border border-[#eeebf7] dark:border-line";
const CARD = `${SHELL} ${EDGE} gap-4 p-6`;

/** Icon bubble: 40px, round, the brand at 12% behind a 20px brand icon. */
const BUBBLE =
  "grid size-10 shrink-0 place-items-center rounded-full bg-[rgb(91_46_255/0.12)] text-primary";

type Period = { from: string; to: string };

export function Component() {
  const child = useSelectedChild();
  return <WeeklyReport key={child.id} childId={child.id} childName={child.name} />;
}

function WeeklyReport({ childId, childName }: { childId: string; childName: string }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const [weeks, setWeeks] = useState<InsightWeek[]>([]);
  // The week chosen in "From"; the last finished week until the parent picks one.
  const [period, setPeriod] = useState<Period>();
  const [report, setReport] = useState<ApiResult<WeeklyInsight | null>>();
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
    const result = await getWeeklyInsight(session.token, childId, period);
    if (call !== asked.current) return;
    setReport(result);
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

  // The week picked shows at once in From and To, before its report comes.
  const shown: Period | undefined =
    period ?? (report?.ok && report.data ? report.data : undefined) ?? weeks[0];

  return (
    <>
      <PageTitle title={t.title} />
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-1">
          <h2 className="text-[32px] leading-10 font-bold text-ink">{t.title}</h2>
          <p className="leading-6 font-medium text-ink-muted">{t.subtitle}</p>
        </div>
        {shown && weeks.length > 0 && (
          <div className="flex w-full flex-col gap-2 sm:w-auto">
            <div className="flex gap-4">
              <div className="flex-1 sm:w-[198px] sm:flex-none">
                <DateField
                  id="weekly-from"
                  label={t.from}
                  value={formatDay(locale, shown.from)}
                  picker={{
                    value: shown.from,
                    min: weeks.at(-1)!.from,
                    max: weeks[0]!.to,
                    // Any day picked stands for its whole week: the API makes reports by week.
                    onPick: (day) => {
                      const week = weeks.find((item) => item.from <= day && day <= item.to);
                      // Another day of the same week asks nothing again.
                      if (week && week.from !== shown.from)
                        setPeriod({ from: week.from, to: week.to });
                    },
                  }}
                />
              </div>
              <div className="flex-1 sm:w-[198px] sm:flex-none">
                <DateField id="weekly-to" label={t.to} value={formatDay(locale, shown.to)} />
              </div>
            </div>
            <p className="text-sm leading-5 font-medium text-ink-muted">
              {t.period
                .replace("{from}", formatDay(locale, shown.from))
                .replace("{to}", formatDay(locale, shown.to))}
            </p>
          </div>
        )}
      </div>

      <div
        aria-busy={loading || undefined}
        className={`flex flex-col gap-6 transition-opacity ${report && loading ? "opacity-60" : ""}`}
      >
        {!report ? (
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
        ) : !report.ok ? (
          <div role="alert" className={`${CARD} items-start`}>
            <p className="font-bold text-ink">{t.loadFailed}</p>
            <Button variant="secondary" onClick={() => void load()}>
              {dict.common.retry}
            </Button>
          </div>
        ) : !report.data ? (
          // A week without a report (yet): "States · Weekly report not ready" (Osama, 15/12).
          <ReportPending childId={childId} />
        ) : (
          <Report
            key={report.data?.id ?? shown?.from ?? "empty"}
            report={report.data}
            week={shown}
            childId={childId}
            childName={childName}
          />
        )}
      </div>
    </>
  );
}

/**
 * The design's date field, as on Child growth: 64px tall, a calendar icon and a violet outline.
 * With `picker`, clicking it (or Enter, Space or Arrow down) opens the browser's own date picker.
 */
function DateField({
  id,
  label,
  value,
  picker,
}: {
  id: string;
  label: string;
  value: string;
  picker?: { value: string; min: string; max: string; onPick: (day: string) => void };
}) {
  const input = useRef<HTMLInputElement>(null);
  const open = () => {
    try {
      input.current?.showPicker();
    } catch {
      // A browser without showPicker(): the field just shows the week.
    }
  };
  return (
    <div className="relative">
      <TextField
        id={id}
        label={label}
        value={value}
        readOnly
        className={`h-16 border-[#9c8eff]! ps-11! in-data-[theme=dark]:border-[#7c5cff]! ${picker ? "cursor-pointer" : ""}`}
        aria-haspopup={picker ? "dialog" : undefined}
        onClick={picker ? open : undefined}
        onKeyDown={
          picker
            ? (event) => {
                if (event.key === "Enter" || event.key === " " || event.key === "ArrowDown") {
                  event.preventDefault();
                  open();
                }
              }
            : undefined
        }
      />
      <CalendarIcon className="pointer-events-none absolute start-4 bottom-[22px] size-5 text-primary" />
      {picker && (
        <input
          ref={input}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          data-testid={`${id}-picker`}
          className="pointer-events-none absolute inset-x-0 bottom-0 h-16 w-full opacity-0"
          value={picker.value}
          min={picker.min}
          max={picker.max}
          onChange={(event) => {
            if (event.target.value) picker.onPick(event.target.value);
          }}
        />
      )}
    </div>
  );
}

/** The week's seven days, none of them active: the Consistency card of a week without its days. */
function emptyDays(from: string): DayActivity[] {
  const start = Date.parse(`${from}T00:00:00Z`);
  return Array.from({ length: 7 }, (_, index) => ({
    date: new Date(start + index * 86_400_000).toISOString().slice(0, 10),
    active: false,
  }));
}

/**
 * The report's cards, always all five. A week without a report (`report` null), or a card without
 * lines, shows its card empty: the design has no frame for that, so the empty lines are ours.
 */
function Report({
  report,
  week,
  childId,
  childName,
}: {
  report: WeeklyInsight | null;
  week: Period | undefined;
  childId: string;
  childName: string;
}) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const text = (line: Words) => line[locale];
  const headline = report?.summaryTitle ?? report?.message;
  const days =
    report?.dailyActivity ?? (report?.consistency.length || !week ? null : emptyDays(week.from));

  return (
    <>
      {/* An older report without a headline has no Summary card; no report has "on its way". */}
      {(headline ?? !report) && (
        <section className={CARD}>
          <span className="inline-flex w-fit items-center gap-1 rounded-full bg-[rgb(91_46_255/0.12)] px-2.5 py-1 text-xs leading-4 font-bold text-primary">
            <SparklesIcon className="size-4" />
            {t.summary}
          </span>
          <div className="flex flex-col gap-2">
            <h3 className="text-2xl leading-8 font-bold text-ink">
              {headline ? text(headline) : t.pendingTitle}
            </h3>
            {!headline && <p className="leading-6 font-medium text-ink-muted">{t.pendingBody}</p>}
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
          the design's phone order: Progress, Consistency, Needs reinforcement, Recommended actions. */}
      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start">
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          {report?.progress.length && !report.subjectPercentages ? (
            <ReportCard icon={ChartColumnIcon} title={t.progress}>
              <Lines lines={report.progress} />
            </ReportCard>
          ) : (
            // The four domains' bars; empty ("not assessed") until the API sends percentages.
            <ReportCard icon={ChartColumnIcon} title={t.progress} hint={t.progressHint}>
              <DomainBars bars={statusBars(report?.subjectPercentages ?? [])} />
            </ReportCard>
          )}
          <ReportCard
            icon={TargetIcon}
            title={t.reinforcement}
            hint={t.reinforcementHint}
            className="order-3 lg:order-none"
          >
            {!report?.reinforcement.length ? (
              <Empty>{t.reinforcementEmpty}</Empty>
            ) : (
              <ul className="flex flex-col gap-3">
                {report.reinforcement.map((line) => (
                  <li key={line.en} className="flex items-start gap-2 rounded-2xl bg-raised p-3">
                    <CircleAlertIcon className="mt-0.5 size-5 shrink-0 text-primary" />
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="leading-6 font-bold text-ink">{text(line)}</span>
                      {line.detail && (
                        <span className="text-sm leading-5 font-medium text-ink-muted">
                          {text(line.detail)}
                        </span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </ReportCard>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          {days ? (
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
          ) : (
            <ReportCard icon={CalendarIcon} title={t.consistency} className="order-2 lg:order-none">
              {report?.consistency.length ? (
                <Lines lines={report.consistency} />
              ) : (
                <Empty>{t.consistencyEmpty}</Empty>
              )}
            </ReportCard>
          )}
          <ReportCard
            icon={RocketIcon}
            title={t.actions}
            hint={t.actionsHint.replace("{name}", isolate(childName))}
            selected
            className="order-4 lg:order-none"
          >
            {!report?.recommendedActions.length ? (
              <Empty>{t.actionsEmpty}</Empty>
            ) : (
              <ul className="flex flex-col gap-3">
                {report.recommendedActions.map((action) => (
                  <RecommendedAction
                    key={action.contentId}
                    childId={childId}
                    insightId={report.id}
                    contentId={action.contentId}
                    text={text(action)}
                    details={actionDetails(locale, dict, action)}
                  />
                ))}
              </ul>
            )}
          </ReportCard>
        </div>
      </div>
    </>
  );
}

/** A card's empty line, until the API has something for it. */
/**
 * "Report pending" (Figma `251:15727`): 640px wide and centred, space/8 inside, space/3 between; the
 * grey planet (140px), the heading and its line, and one dot per day of the last 7 with the active
 * ones filled ("4 of 7 days gathered"), from the child's status. The dots wait for the status and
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
  selected,
  className = "",
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
  /** Recommended actions: a 2px brand border (border/selected). */
  selected?: boolean;
  /** Its place in the phone's one-column order. */
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={`${selected ? `${SHELL} gap-4 border-2 border-primary p-6` : CARD} ${className}`}
    >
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

function Lines({ lines }: { lines: Words[] }) {
  const { locale } = useI18n();
  return (
    <ul className="flex flex-col gap-3">
      {lines.map((line) => (
        <li key={line.en} className="leading-6 font-medium text-ink">
          {line[locale]}
        </li>
      ))}
    </ul>
  );
}

type WeeklyWords = ReturnType<typeof useI18n>["dict"]["weekly"];

/** "5 active days · 2 rest days" ("5 أيام نشطة · يوما راحة"). */
function dayCounts(
  locale: ReturnType<typeof useI18n>["locale"],
  t: WeeklyWords,
  days: DayActivity[],
) {
  const active = days.filter((day) => day.active).length;
  return `${plural(locale, active, t.activeDays)} · ${plural(locale, days.length - active, t.restDays)}`;
}

type Dictionary = ReturnType<typeof useI18n>["dict"];

/** An activity's minutes and domain, as the design writes them: "5 min · Arabic" ("5 دقائق · العربية"). */
function actionDetails(
  locale: ReturnType<typeof useI18n>["locale"],
  dict: Dictionary,
  action: RecommendedActionData,
): string {
  const parts: string[] = [];
  if (action.minutes !== null)
    parts.push(plural(locale, action.minutes, dict.weekly.actionMinutes));
  const domain = domainName(dict, action.domain);
  if (domain) parts.push(domain);
  return parts.join(" · ");
}

function domainName(dict: Dictionary, domain: string | null): string | undefined {
  if (domain === "quran") return dict.weekly.quran;
  if (domain && domain in dict.growth.domains)
    return dict.growth.domains[domain as keyof Dictionary["growth"]["domains"]];
  return undefined;
}

/**
 * The week's days, Monday first: a 36px circle each, a check on success/tint when the child
 * learned that day, a dash on secondary for a rest day, and the day's short name below.
 */
function WeekDays({ days }: { days: DayActivity[] }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  return (
    <ol className="flex flex-wrap gap-2">
      {days.map((day) => {
        const weekday = new Date(`${day.date}T00:00:00Z`).getUTCDay();
        // Read as "Sun, active" ("أحد، نشط"): the circle says it only by its look.
        const state = `${locale === "ar" ? "، " : ", "}${day.active ? t.dayActive : t.dayRest}`;
        return (
          <li key={day.date} className="flex w-9 flex-col items-center gap-2.5">
            <span
              aria-hidden="true"
              className={[
                "grid size-9 place-items-center rounded-full text-sm leading-5 font-bold",
                day.active ? "bg-success-tint text-success" : "bg-secondary text-primary",
              ].join(" ")}
            >
              {day.active ? <CheckIcon className="size-4" /> : "–"}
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

/**
 * A recommended activity and its "Add to family tasks" (Secondary). Once added, or when it was
 * already there, the button gives way to a note; when the activity is no longer published, so
 * does it, with that note instead.
 */
function RecommendedAction({
  childId,
  insightId,
  contentId,
  text,
  details,
}: {
  childId: string;
  insightId: string;
  contentId: string;
  text: string;
  /** "5 min · Arabic", or empty when the API gives neither. */
  details: string;
}) {
  const { dict } = useI18n();
  const t = dict.weekly;
  const [state, setState] = useState<"idle" | "busy" | AddTaskResult>("idle");
  const done = state === "added" || state === "already-added";

  async function add() {
    const session = getSession();
    if (session.status !== "signed-in" || state === "busy") return;
    setState("busy");
    setState(await addRecommendedTask(session.token, childId, insightId, contentId));
  }

  return (
    <li className="flex flex-col items-start gap-6 rounded-2xl bg-background p-4">
      <div className="flex flex-col gap-1">
        <p className="leading-6 font-bold text-ink">{text}</p>
        {details && <p className="text-sm leading-5 font-medium text-ink-muted">{details}</p>}
      </div>
      {!done && state !== "gone" && (
        <Button variant="secondary" loading={state === "busy"} onClick={() => void add()}>
          {t.addTask}
        </Button>
      )}
      <p role="status" className="empty:hidden">
        {done && (
          <span className="inline-flex items-center gap-2 leading-6 font-bold text-success">
            <CheckIcon className="size-5" />
            {state === "added" ? t.taskAdded : t.taskAlready}
          </span>
        )}
      </p>
      {(state === "gone" || state === "failed") && (
        <p role="alert" className="leading-6 font-medium text-danger">
          {state === "gone" ? t.taskGone : t.taskFailed}
        </p>
      )}
    </li>
  );
}
