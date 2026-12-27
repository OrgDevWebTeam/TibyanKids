import { useState } from "react";
import { AlertBanner, Button } from "@tibyan/ui";
import { PageTitle } from "@/shared/components/page-title";
import { fill } from "@/shared/utils/auth-rules";
import type { ChildDetails } from "@/shared/api/children-api";
import { CalendarIcon } from "@/shared/components/dashboard-icons";
import { DashboardLoading } from "@/features/parent/components/dashboard-loading";
import { dayPart } from "@/features/parent/utils/dashboard-rules";
import {
  dayProgress,
  pendingFromEarlier,
  splitPending,
  tasksOf,
  todaysMissions,
} from "@/shared/utils/mission-day";
import type { FamilyMission } from "@/shared/api/missions-api";
import { useChildMissions } from "@/features/parent/hooks/use-child-missions";
import { formatTemplate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useSession } from "@/shared/session/session-store";
import { useNameAmongSeveral, useSelectedChild } from "@/features/parent/utils/dashboard-context";
import {
  GrowthMapCard,
  QuranCard,
  TeacherMessageCard,
} from "@/features/parent/components/home-cards";
import { InsightCard, useWeekInsight } from "@/features/parent/components/insight-card";
import { StatusCard } from "@/features/parent/components/status-card";
import { TodayCard, WaitingCard } from "@/features/parent/components/home-tasks";

// P01, the dashboard home (Figma "Parent Dashboard", section 1): the greeting, Status at a glance
// (#176), then Today's priorities. Start column: Today's tasks (answered today, and open ones with
// the one-tap observation), Pending observations (the latest earlier day's, and the older days' behind
// "1 more from Saturday", in the same card) and From the growth map. End column: This week's insight (BE-12), the teacher's
// latest message and Quran progress. The last three show only when their APIs have something.

/** Keeps a name in its own direction inside a sentence of the other language. */
const isolate = (text: string) => `⁨${text}⁩`;

/** The first page of the chosen child. */
export function Component() {
  const child = useSelectedChild();
  return <Home key={child.id} child={child} />;
}

/** The child's tasks, status and latest report. */
function Home({ child }: { child: ChildDetails }) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;
  const tasks = dict.familyTasks;
  const session = useSession();
  const name = session.status === "signed-in" ? session.name : undefined;
  const now = new Date();
  const part = dayPart(now);
  const { state, announcement, reload, observe, finish } = useChildMissions(child.id, tasks.saved);
  const week = useWeekInsight(child.id);
  const missions = state.status === "ready" ? state.missions : [];
  const given = todaysMissions(missions, now);
  // The child's tasks only: what is suggested to the parents is on Family tasks
  const today = tasksOf(given);
  const pending = pendingFromEarlier(missions, now);
  const { latest, rest, restDay } = splitPending(pending);
  const latestDay = latest[0] && new Date(latest[0].assignedAt);
  const progress = dayProgress(today);
  const stories = week.status === "ready" ? week.stories : null;
  const [showRest, setShowRest] = useState(false);
  const nameShown = useNameAmongSeveral();

  /** The line under a task: its domain and the parent's answer. */
  const meta = (mission: FamilyMission) =>
    [
      mission.domain && tasks.domains[mission.domain],
      mission.observation && tasks.answered[mission.observation.status],
    ]
      .filter(Boolean)
      .join(" · ");

  // States · Dashboard loading, as designed (Figma "tibyan v2").
  if (state.status === "loading") {
    return (
      <>
        <PageTitle title={dict.screens.dashboard} />
        <DashboardLoading />
      </>
    );
  }

  return (
    <>
      <PageTitle title={dict.screens.dashboard} />
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">
            {name ? fill(t.greeting[part], { name: isolate(name) }) : t.greetingNoName[part]}
          </h1>
          <p className="leading-6 font-medium text-ink-muted">
            {fill(t.intro, { child: isolate(child.name) })}
          </p>
        </div>
        {week.status === "ready" && week.insight && (
          <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-3 py-1 text-caption leading-none font-extrabold text-on-secondary">
            <CalendarIcon className="size-4 shrink-0" />
            {t.insight.ready}
          </span>
        )}
      </header>

      <StatusCard childId={child.id} />

      <section aria-labelledby="priorities" className="flex flex-col gap-6">
        <div className="flex flex-col">
          <h2 id="priorities" className="text-xl leading-7 font-bold text-ink">
            {t.priorities}
          </h2>
          {state.status === "ready" && progress.total > 0 && (
            <p className="text-sm leading-[22px] font-medium text-ink-muted">
              {formatTemplate(locale, t.progress, progress)}
            </p>
          )}
        </div>

        <p className="sr-only" role="status">
          {announcement}
        </p>

        {state.status === "failed" && (
          <AlertBanner
            tone="danger"
            action={
              <Button variant="secondary" onClick={() => void reload()}>
                {dict.common.retry}
              </Button>
            }
          >
            {dict.common.loadFailed}
          </AlertBanner>
        )}

        {/* Priorities grid: two columns, the family's tasks and then the week. */}
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-6">
            <TodayCard
              today={today}
              child={child}
              state={state}
              missions={missions}
              nameShown={nameShown}
              meta={meta}
              observe={observe}
              finish={finish}
            />

            {latestDay && (
              <WaitingCard
                latestDay={latestDay}
                pending={pending}
                latest={latest}
                nameShown={nameShown}
                meta={meta}
                observe={observe}
                finish={finish}
                showRest={showRest}
                rest={rest}
                setShowRest={setShowRest}
                restDay={restDay}
              />
            )}
            {stories && <GrowthMapCard stories={stories} />}
          </div>
          <div className="flex flex-col gap-6">
            <InsightCard week={week} />
            <TeacherMessageCard childId={child.id} />
            <QuranCard childId={child.id} />
          </div>
        </div>
      </section>
    </>
  );
}
