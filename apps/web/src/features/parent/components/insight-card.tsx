import { buttonClasses, Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { childPage } from "@/shared/utils/child-address";
import { SparklesIcon, TargetIcon } from "@/shared/components/dashboard-icons";
import { getGrowth, type NextGoal, type StoryDecisions } from "@/features/parent/api/growth-api";
import { nextGoals } from "@/features/parent/utils/growth-cards";
import { type Words } from "@/shared/api/notifications-api";
import {
  formatWeek,
  getWeeklyInsight,
  type WeeklyInsight,
} from "@/features/parent/utils/weekly-insights";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { HOME_CARD, HOME_LINK, HomeCardHeader } from "./home-card";

// This week's insight on the dashboard home (Figma "Parent Dashboard", section 1: Weekly report
// insight): the last finished week's report (BE-12) and the child's next goals (Growth Map). The
// design's one sentence about the week comes with the report's summary; until then the card shows
// the report's own lines.

export type WeekInsight =
  | { status: "loading" }
  | { status: "failed" }
  | {
      status: "ready";
      insight: WeeklyInsight | null;
      goals: NextGoal[];
      /** The week's story decisions from the Growth Map ("From the growth map"), or null. */
      stories: StoryDecisions | null;
    };

/** The week's report, the goals and the stories. */
export function useWeekInsight(childId: string): WeekInsight {
  // Without the goals the report still shows
  const [week, setWeek] = useState<WeekInsight>({ status: "loading" });
  useEffect(() => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    let live = true;
    void Promise.all([
      getWeeklyInsight(session.token, childId),
      getGrowth(session.token, childId),
    ]).then(([insight, growth]) => {
      if (!live) return;
      if (!insight.ok) return setWeek({ status: "failed" });
      const goals = growth.ok ? nextGoals(growth.data.domains) : [];
      const stories = growth.ok ? growth.data.stories : null;
      setWeek({ status: "ready", insight: insight.data, goals, stories });
    });
    return () => {
      live = false;
    };
  }, [childId]);
  return week;
}

/** The latest weekly report in short. */
export function InsightCard({ week }: { week: WeekInsight }) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard.insight;
  const report = dict.weekly;
  const weekly = childPage(locale, "weekly", useSelectedChild().id);
  const insight = week.status === "ready" ? week.insight : null;

  return (
    <article aria-labelledby="week-insight" className={HOME_CARD}>
      <HomeCardHeader
        id="week-insight"
        icon={<SparklesIcon />}
        title={t.title}
        sub={insight ? formatWeek(locale, insight) : undefined}
        end={
          <Link to={weekly} className={HOME_LINK}>
            {t.fullReport}
          </Link>
        }
      />
      {week.status === "loading" && (
        <div role="status">
          <span className="sr-only">{dict.dashboard.gathering}</span>
          <Skeleton className="h-12 w-full" />
        </div>
      )}
      {week.status === "failed" && (
        <p role="alert" className="leading-6 font-medium text-ink-muted rtl:leading-7">
          {report.loadFailed}
        </p>
      )}
      {week.status === "ready" && (
        <p className="leading-6 font-medium text-ink rtl:leading-7">
          {insight ? sentence(insight, locale) : `${report.pendingTitle}. ${report.pendingBody}.`}
        </p>
      )}
      {week.status === "ready" && week.goals.length > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl bg-raised p-4">
          <h4 className="leading-6 font-bold text-ink">{t.nextGoals}</h4>
          <ul className="flex flex-col gap-2">
            {week.goals.map((goal) => (
              <li
                key={goal.id}
                className="flex items-start gap-2 text-sm leading-[22px] font-medium text-ink rtl:leading-6"
              >
                <TargetIcon className="mt-[3px] size-4 shrink-0 text-link" />
                {goal.name[locale]}
              </li>
            ))}
          </ul>
        </div>
      )}
      {insight && (
        <Link to={weekly} className={`${buttonClasses("secondary")} self-start`}>
          {t.review}
        </Link>
      )}
    </article>
  );
}

/** What the report says in short: its note when the week held too little, or its progress. */
function sentence(insight: WeeklyInsight, locale: keyof Words): string {
  if (insight.message) return insight.message[locale];
  return insight.progress.map((line) => line[locale]).join(" · ");
}
