import { AlertBanner, Button, EmptyState, Skeleton } from "@tibyan/ui";
import { useState } from "react";
import { PageTitle } from "@/shared/components/page-title";
import { fill } from "@/shared/utils/auth-rules";
import { InfoIcon } from "@/shared/components/dashboard-icons";
import {
  dayProgress,
  familyTasksOf,
  pendingFromEarlier,
  splitPending,
  tasksOf,
  todaysMissions,
} from "@/shared/utils/mission-day";
import { dayKey, weekLabel, weekProgress, weekStart } from "@/features/parent/utils/mission-week";
import type { FamilyMission } from "@/shared/api/missions-api";
import { TaskCard } from "@/features/parent/components/task-card";
import { useChildMissions } from "@/features/parent/hooks/use-child-missions";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { useNameAmongSeveral, useSelectedChild } from "@/features/parent/utils/dashboard-context";
import { RecommendedActions } from "@/features/parent/components/recommended-actions";
import {
  WeekSwitcher,
  ValueCard,
  WeekCard,
  ValueLoop,
} from "@/features/parent/components/task-week";
import { PendingTasks, TodayTasks } from "@/features/parent/components/task-sections";

// Family tasks (P03, FR-FAM-002): today's timeline, with "This week" and "How observations help" beside it.

/** The tasks of the chosen child. */
export function Component() {
  const child = useSelectedChild();
  return <ChildTasks key={child.id} childId={child.id} childName={child.name} />;
}

/** The child's tasks, day by day. */
function ChildTasks({ childId, childName }: { childId: string; childName: string }) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks;
  const nameShown = useNameAmongSeveral();
  // 0 is this week, -1 last week, and so on: the switcher never goes past this week.
  const [offset, setOffset] = useState(0);
  const [showRest, setShowRest] = useState(false);
  const current = offset === 0;
  const now = new Date();
  const start = weekStart(now, offset);
  // This week shows the latest missions, so an open one from last week waits here; another week only its own.
  const { state, announcement, reload, observe, finish, addNote } = useChildMissions(
    childId,
    t.saved,
    current ? undefined : dayKey(start),
  );
  const missions = state.status === "ready" ? state.missions : [];
  const shown = current ? todaysMissions(missions, now) : missions;
  const today = current ? tasksOf(shown) : [];
  const family = familyTasksOf(shown);
  const earlier = tasksOf(missions);
  const pending = current ? pendingFromEarlier(missions, now) : [];
  // Pending observations: the latest earlier day's, the others behind "1 more from Saturday" (Ola, 14/12).
  const { latest, rest, restDay } = splitPending(pending);
  const [first] = latest;
  const latestDay = first ? new Date(first.assignedAt) : undefined;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const weekday = (date: Date) => formatDate(locale, date, { weekday: "long" });
  const pendingSub =
    !latestDay || latestDay.toDateString() === yesterday.toDateString()
      ? t.pendingSub
      : fill(t.pendingSubOn, { day: weekday(latestDay) });
  const weeklyValue = current && state.status === "ready" ? state.weeklyValue : undefined;
  const label = weekLabel(locale, t.week.label, start);
  const progress = dayProgress(today);
  // "1 of 2 missions done today"; in Arabic the total has its own form ("تمّت مهمة من مهمتين اليوم").
  const progressText = fill(t.dayProgress[new Intl.PluralRules(locale).select(progress.done)], {
    done: formatNumber(locale, progress.done),
    total: plural(locale, progress.total, t.dayTotal),
  });

  const pendingMeta = (mission: FamilyMission) =>
    [
      formatDate(locale, new Date(mission.assignedAt), { weekday: "long" }),
      mission.domain && t.domains[mission.domain],
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <>
      <PageTitle title={t.title} />
      {/* Page header: the title, with the week switcher beside it, under it on phones. */}
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
          <h1 className="text-[2rem] leading-10 font-bold text-ink">{t.title}</h1>
          <p className="leading-6 font-medium text-ink-muted">{t.subtitle}</p>
        </div>
        <WeekSwitcher
          label={label}
          canGoNext={!current}
          onPrevious={() => setOffset((value) => value - 1)}
          onNext={() => setOffset((value) => Math.min(0, value + 1))}
        />
      </header>

      <ValueLoop />

      <p className="sr-only" role="status">
        {announcement}
      </p>

      {/* Today's timeline, and the 340px rail beside it from 1280px. */}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px] xl:items-start">
        <div className="flex min-w-0 flex-col gap-4">
          {state.status === "loading" && (
            <div aria-busy="true" className="flex flex-col gap-4">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-56 w-full" />
            </div>
          )}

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

          {state.status === "ready" && current && missions.length === 0 && (
            <EmptyState title={t.emptyTitle} description={t.emptyBody} headingLevel={2} />
          )}

          {state.status === "ready" && !current && missions.length === 0 && (
            <EmptyState title={t.week.emptyTitle} description={t.emptyBody} headingLevel={2} />
          )}

          {!current && earlier.length > 0 && (
            // Another week: its missions, newest first. Unnamed, as the rail's card already carries the week's name.
            <section className="flex flex-col gap-4">
              <h2 className="sr-only">{label}</h2>
              {earlier.map((mission) => (
                <TaskCard
                  key={mission.id}
                  t={t}
                  locale={locale}
                  mission={mission}
                  childName={nameShown}
                  onObserve={observe}
                  onFinish={finish}
                />
              ))}
            </section>
          )}

          {today.length > 0 && (
            // Day progress: how many of today's missions are answered.
            <div className="flex flex-col gap-3">
              <p className="text-lg leading-6 font-bold text-ink">{progressText}</p>
              <div
                role="meter"
                aria-label={progressText}
                aria-valuemin={0}
                aria-valuemax={progress.total}
                aria-valuenow={progress.done}
                className="h-2 overflow-hidden rounded-full bg-line"
              >
                <div
                  className="h-full rounded-full bg-success"
                  style={{ width: `${(progress.done / progress.total) * 100}%` }}
                />
              </div>
            </div>
          )}

          {pending.length > 0 && (
            <PendingTasks
              pendingSub={pendingSub}
              pending={pending}
              showRest={showRest}
              latest={latest}
              nameShown={nameShown}
              pendingMeta={pendingMeta}
              observe={observe}
              finish={finish}
              rest={rest}
              setShowRest={setShowRest}
              restDay={restDay}
            />
          )}

          {/* Always there, so a day without a planned task says so (25/12). */}
          {current && missions.length > 0 && (
            <TodayTasks
              today={today}
              nameShown={nameShown}
              observe={observe}
              finish={finish}
              addNote={addNote}
            />
          )}

          {state.status === "ready" && (
            <RecommendedActions
              childId={childId}
              childName={childName}
              tasks={family}
              current={current}
              nameShown={nameShown}
              onObserve={observe}
              onFinish={finish}
            />
          )}
        </div>
        <div className="flex flex-col gap-6">
          {weeklyValue && <ValueCard value={weeklyValue} />}
          {state.status === "ready" && (
            <WeekCard
              title={current ? t.week.title : label}
              days={weekProgress(earlier, start, now)}
            />
          )}
          <ObservationsHelp childName={childName} />
        </div>
      </div>
    </>
  );
}

/** How the parent's answers help. */
function ObservationsHelp({ childName }: { childName: string }) {
  const { dict } = useI18n();
  const t = dict.familyTasks.observationsHelp;

  return (
    <section
      aria-labelledby="observations-help"
      className="flex flex-col gap-4 rounded-button border border-info-tint bg-info-tint p-6"
    >
      <div className="flex items-center gap-2 text-info">
        <InfoIcon />
        <h2 id="observations-help" className="leading-6 font-bold">
          {t.title}
        </h2>
      </div>
      {/* Body Small: 14/22, 14/24 in Arabic. The name keeps its own direction. */}
      <p className="text-sm leading-[22px] font-medium text-ink rtl:leading-6">
        {fill(t.body, { child: `⁨${childName}⁩` })}
      </p>
    </section>
  );
}
