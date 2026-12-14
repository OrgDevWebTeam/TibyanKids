import { AlertBanner, Button } from "@tibyan/ui";
import { Link } from "react-router";
import { PageTitle } from "@/components/page-title";
import { fill } from "@/features/auth/auth-rules";
import { type ChildDetails } from "@/features/children/children-api";
import { childPage } from "@/features/dashboard/child-address";
import { CalendarIcon, EyeIcon, ListChecksIcon } from "@/features/dashboard/dashboard-icons";
import { DashboardLoading } from "@/features/dashboard/dashboard-loading";
import { dayPart } from "@/features/dashboard/dashboard-rules";
import { dayProgress, pendingFromEarlier, todaysMissions } from "@/features/missions/mission-day";
import { type FamilyMission } from "@/features/missions/missions-api";
import { TaskRow } from "@/features/missions/task-card";
import { useChildMissions } from "@/features/missions/use-child-missions";
import { formatDate, formatNumber, formatTemplate } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { useSession } from "@/lib/session/session-store";
import { useSelectedChild } from "./dashboard-context";
import { HOME_CARD as CARD, HOME_LINK, HomeCardHeader as CardHeader } from "./home-card";
import { InsightCard, useWeekInsight } from "./insight-card";
import { StatusCard } from "./status-card";

// P01, the dashboard home (Figma "Parent Dashboard", section 1): the greeting, Status at a glance
// (#176), then Today's priorities: Today's tasks (answered today, and open ones with the one-tap
// observation) and Pending observations (still open from an earlier day), and beside them This
// week's insight (BE-12). Teacher messages, Quran progress and the growth map come with their
// APIs.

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
  const { state, announcement, reload, observe } = useChildMissions(child.id, tasks.saved);
  const week = useWeekInsight(child.id);
  const missions = state.status === "ready" ? state.missions : [];
  const today = todaysMissions(missions, now);
  const pending = pendingFromEarlier(missions, now);
  const progress = dayProgress(today);

  /** The line under a task: its day (for an earlier one), its domain, and the parent's answer. */
  const meta = (mission: FamilyMission, withDay = false) =>
    [
      withDay ? formatDate(locale, new Date(mission.assignedAt), { weekday: "long" }) : undefined,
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
                sub={t.todayTasksSub}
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
                  meta={meta(mission)}
                  onObserve={observe}
                />
              ))}
            </article>

            {pending.length > 0 && (
              <article aria-labelledby="pending-observations" className={CARD}>
                <CardHeader
                  id="pending-observations"
                  icon={<EyeIcon />}
                  title={tasks.pendingTitle}
                  sub={tasks.pendingSub}
                  end={
                    <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-secondary px-2 py-1 text-caption leading-none font-extrabold text-on-secondary">
                      {formatNumber(locale, pending.length)}
                    </span>
                  }
                />
                {pending.map((mission) => (
                  <TaskRow
                    key={mission.id}
                    t={tasks}
                    locale={locale}
                    mission={mission}
                    meta={meta(mission, true)}
                    onObserve={observe}
                  />
                ))}
              </article>
            )}
          </div>
          <InsightCard week={week} />
        </div>
      </section>
    </>
  );
}
