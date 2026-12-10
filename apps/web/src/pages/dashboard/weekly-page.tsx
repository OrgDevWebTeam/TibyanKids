import { Button, SelectField, Skeleton, TextField } from "@tibyan/ui";
import {
  type ComponentType,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { PageTitle } from "@/components/page-title";
import {
  CalendarIcon,
  ChartColumnIcon,
  CircleAlertIcon,
  RocketIcon,
  SparklesIcon,
  TargetIcon,
} from "@/features/dashboard/dashboard-icons";
import { type Words } from "@/features/notifications/notifications-api";
import {
  type InsightWeek,
  type WeeklyInsight,
  formatDay,
  getWeeklyInsight,
  listInsightWeeks,
} from "@/features/notifications/weekly-insights";
import { useI18n } from "@/i18n/locale-data";
import { type ApiResult } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";
import { useSelectedChild } from "./dashboard-context";

// Weekly report (FE-12, BE-12): Figma "Parent Dashboard", section 4 "Weekly Reports", and section
// 10 "States · Weekly report not ready". The chosen child's report for one finished week
// (GET /children/:id/insights/weekly): its progress, consistency, what needs reinforcement and
// what to do together, as the API writes them (facts only). A week with too little evidence says
// so in the Summary card and draws no conclusion.
//
// The API takes whole weeks only, so "From" lists the last 12 weeks (…/weekly/history) and "To"
// follows it. The API has no summary sentence, no domain meters or "+8%", no day-by-day
// consistency and no "Add to family tasks", so those parts of the design come with it; until then
// each card shows the API's lines, and a card without lines is not shown.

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
  return <WeeklyReport key={child.id} childId={child.id} />;
}

function WeeklyReport({ childId }: { childId: string }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const [weeks, setWeeks] = useState<InsightWeek[]>([]);
  // The week chosen in "From"; the last finished week until the parent picks one.
  const [period, setPeriod] = useState<Period>();
  const [report, setReport] = useState<ApiResult<WeeklyInsight | null>>();
  // Only the answer for the week asked last is shown, when the parent changes week quickly.
  const asked = useRef(0);

  const load = useCallback(async () => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    const call = ++asked.current;
    setReport(undefined);
    const result = await getWeeklyInsight(session.token, childId, period);
    if (call === asked.current) setReport(result);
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

  const shown: Period | undefined =
    (report?.ok && report.data ? report.data : undefined) ?? period ?? weeks[0];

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
              <div className="flex-1 sm:w-48 sm:flex-none">
                <SelectField
                  id="weekly-from"
                  label={t.from}
                  value={shown.from}
                  options={weeks.map((week) => ({
                    value: week.from,
                    label: formatDay(locale, week.from),
                  }))}
                  onChange={(event) => {
                    const week = weeks.find((item) => item.from === event.target.value);
                    if (week) setPeriod({ from: week.from, to: week.to });
                  }}
                />
              </div>
              <div className="flex-1 sm:w-48 sm:flex-none">
                <TextField
                  id="weekly-to"
                  label={t.to}
                  value={formatDay(locale, shown.to)}
                  readOnly
                />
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

      {!report ? (
        <div aria-busy="true" className="flex flex-col gap-6">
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
        // "Report pending": the week has no report (yet). The design's planet picture and its
        // "4 of 7 days gathered" dots are not in the app or the API.
        <section
          className={`${SHELL} ${EDGE} mx-auto w-full max-w-[640px] items-center gap-3 p-8 text-center`}
        >
          <h3 className="text-2xl leading-8 font-bold text-ink">{t.pendingTitle}</h3>
          <p className="leading-6 font-medium text-ink-muted">{t.pendingBody}</p>
        </section>
      ) : (
        <Report report={report.data} />
      )}
    </>
  );
}

function Report({ report }: { report: WeeklyInsight }) {
  const { dict, locale } = useI18n();
  const t = dict.weekly;
  const text = (line: Words) => line[locale];

  return (
    <>
      {report.message && (
        <section className={CARD}>
          <span className="inline-flex w-fit items-center gap-1 rounded-full bg-[rgb(91_46_255/0.12)] px-2.5 py-1 text-xs leading-4 font-bold text-primary">
            <SparklesIcon className="size-4" />
            {t.summary}
          </span>
          <h3 className="text-2xl leading-8 font-bold text-ink">{text(report.message)}</h3>
        </section>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <ReportCard icon={ChartColumnIcon} title={t.progress}>
            <Lines lines={report.progress} />
          </ReportCard>
          {report.reinforcement.length > 0 && (
            <ReportCard icon={TargetIcon} title={t.reinforcement} hint={t.reinforcementHint}>
              <ul className="flex flex-col gap-3">
                {report.reinforcement.map((line) => (
                  <li key={line.en} className="flex items-start gap-2 rounded-2xl bg-raised p-3">
                    <CircleAlertIcon className="mt-0.5 size-5 shrink-0 text-primary" />
                    <span className="leading-6 font-bold text-ink">{text(line)}</span>
                  </li>
                ))}
              </ul>
            </ReportCard>
          )}
        </div>
        <div className="flex flex-col gap-6">
          <ReportCard icon={CalendarIcon} title={t.consistency}>
            <Lines lines={report.consistency} />
          </ReportCard>
          {report.recommendedActions.length > 0 && (
            <ReportCard icon={RocketIcon} title={t.actions} selected>
              <ul className="flex flex-col gap-3">
                {report.recommendedActions.map((action) => (
                  <li
                    key={action.contentId}
                    className="rounded-2xl bg-background p-4 leading-6 font-bold text-ink"
                  >
                    {text(action)}
                  </li>
                ))}
              </ul>
            </ReportCard>
          )}
        </div>
      </div>
    </>
  );
}

/** A card of the report: its icon bubble, its title (H5) and hint (Caption), then its lines. */
function ReportCard({
  icon: Icon,
  title,
  hint,
  selected,
  children,
}: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  hint?: string;
  /** Recommended actions: a 2px brand border (border/selected). */
  selected?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={selected ? `${SHELL} gap-4 border-2 border-primary p-6` : CARD}>
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className={BUBBLE}>
          <Icon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col">
          <h3 className="text-lg leading-6 font-bold text-ink">{title}</h3>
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
