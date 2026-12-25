import { useState } from "react";
import { AlertBanner, Button } from "@tibyan/ui";
import { Link } from "react-router";
import { PageTitle } from "@/components/page-title";
import { fill } from "@/features/auth/auth-rules";
import { type ChildDetails } from "@/features/children/children-api";
import { childPage } from "@/features/dashboard/child-address";
import { CalendarIcon, EyeIcon, ListChecksIcon } from "@/features/dashboard/dashboard-icons";
import { DashboardLoading } from "@/features/dashboard/dashboard-loading";
import { dayPart } from "@/features/dashboard/dashboard-rules";
import {
  dayProgress,
  pendingFromEarlier,
  splitPending,
  stillOpen,
  familyTasksOf,
  tasksOf,
  todaysMissions,
} from "@/features/missions/mission-day";
import { type FamilyMission } from "@/features/missions/missions-api";
import { TaskRow } from "@/features/missions/task-card";
import { useChildMissions } from "@/features/missions/use-child-missions";
import { formatDate, formatNumber, formatTemplate, plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { useSession } from "@/lib/session/session-store";
import { useNameAmongSeveral, useSelectedChild } from "./dashboard-context";
import { HOME_CARD as CARD, HOME_LINK, HomeCardHeader as CardHeader } from "./home-card";
import { GrowthMapCard, QuranCard, TeacherMessageCard } from "./home-cards";
import { InsightCard, useWeekInsight } from "./insight-card";
import { StatusCard } from "./status-card";

// P01, the dashboard home (Figma "Parent Dashboard", section 1): the greeting, Status at a glance
// (#176), then Today's priorities. Start column: Today's tasks (answered today, and open ones with
// the one-tap observation), Pending observations (the latest earlier day's, and the older days' behind
// "1 more from Saturday", in the same card) and From the growth map. End column: This week's insight (BE-12), the teacher's
// latest message and Quran progress. The last three show only when their APIs have something.

/** Keeps a name in its own direction inside a sentence of the other language. */
const isolate = (text: string) => `⁨${text}⁩`;

export function Component() {
  const child = useSelectedChild();
  return <Home key={child.id} child={child} />;
}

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
  // The child's tasks first, then what is suggested to the parents
  const today = tasksOf(given);
  const family = familyTasksOf(given);
  const pending = pendingFromEarlier(missions, now);
  const { latest, rest, restDay } = splitPending(pending);
  const latestDay = latest[0] && new Date(latest[0].assignedAt);
  const progress = dayProgress(today);
  const weekday = (date: Date) => formatDate(locale, date, { weekday: "long" });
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
            <article aria-labelledby="today-tasks" className={CARD}>
              <CardHeader
                id="today-tasks"
                icon={<ListChecksIcon />}
                title={t.todayTasks}
                sub={
                  today.length > 0
                    ? plural(locale, today.length, t.todayTasksCount)
                    : t.todayTasksSub
                }
                end={
                  <Link to={childPage(locale, "tasks", child.id)} className={HOME_LINK}>
                    {t.allTasks}
                  </Link>
                }
              />
              {state.status === "ready" && today.length === 0 && (
                <p className="text-ink-muted">
                  {missions.length === 0 ? tasks.emptyBody : t.allCaughtUp}
                </p>
              )}
              {today.map((mission) => (
                <TaskRow
                  key={mission.id}
                  t={tasks}
                  locale={locale}
                  mission={mission}
                  childName={nameShown}
                  meta={meta(mission)}
                  onObserve={observe}
                  onFinish={finish}
                />
              ))}
              {family.length > 0 && (
                <h4 className="border-t border-line pt-4 leading-6 font-bold text-ink-muted">
                  {tasks.familyHeading}
                </h4>
              )}
              {family.map((mission) => (
                <TaskRow
                  key={mission.id}
                  t={tasks}
                  locale={locale}
                  mission={mission}
                  childName={nameShown}
                  meta=""
                  onObserve={observe}
                  onFinish={finish}
                />
              ))}
            </article>

            {latestDay && (
              <article aria-labelledby="pending-observations" className={CARD}>
                <CardHeader
                  id="pending-observations"
                  icon={<EyeIcon />}
                  title={tasks.pendingTitle}
                  sub={tasks.pendingSubOn.replace("{day}", weekday(latestDay))}
                  end={
                    <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-secondary px-2 py-1 text-caption leading-none font-extrabold text-on-secondary">
                      {formatNumber(locale, stillOpen(pending))}
                    </span>
                  }
                />
                {latest.map((mission) => (
                  <TaskRow
                    key={mission.id}
                    t={tasks}
                    locale={locale}
                    mission={mission}
                    childName={nameShown}
                    meta={meta(mission)}
                    onObserve={observe}
                    onFinish={finish}
                  />
                ))}
                {/* The older days' wait here until they are done (Ola, 14/12): "1 more from
                    Saturday" shows them in this card, each with its day. */}
                {showRest
                  ? rest.map((mission) => (
                      <TaskRow
                        key={mission.id}
                        t={tasks}
                        locale={locale}
                        mission={mission}
                        childName={nameShown}
                        meta={[weekday(new Date(mission.assignedAt)), meta(mission)]
                          .filter(Boolean)
                          .join(" · ")}
                        onObserve={observe}
                        onFinish={finish}
                      />
                    ))
                  : rest.length > 0 && (
                      <button
                        type="button"
                        aria-expanded={false}
                        onClick={() => setShowRest(true)}
                        className={`${HOME_LINK} self-start`}
                      >
                        {restDay
                          ? plural(locale, rest.length, tasks.moreFrom).replace(
                              "{day}",
                              weekday(restDay),
                            )
                          : plural(locale, rest.length, tasks.moreEarlier)}
                      </button>
                    )}
              </article>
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
