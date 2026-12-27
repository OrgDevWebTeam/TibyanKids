import type { Dispatch, SetStateAction } from "react";
import type { ObservationAnswer } from "@/features/parent/hooks/use-child-missions";
import type { WeeklyValue, FamilyMission } from "@/shared/api/missions-api";
import { Link } from "react-router";
import type { ChildDetails } from "@/shared/api/children-api";
import { childPage } from "@/shared/utils/child-address";
import { EyeIcon, ListChecksIcon } from "@/shared/components/dashboard-icons";
import { stillOpen } from "@/shared/utils/mission-day";
import { TaskRow } from "@/features/parent/components/task-row";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  HOME_CARD as CARD,
  HOME_LINK,
  HomeCardHeader as CardHeader,
} from "@/features/parent/components/home-card";

type TodayCardProps = {
  today: FamilyMission[];
  child: ChildDetails;
  state:
    | { status: "failed" }
    | { status: "ready"; missions: FamilyMission[]; weeklyValue?: WeeklyValue };
  missions: FamilyMission[];
  nameShown: string | undefined;
  meta: (mission: FamilyMission) => string;
  observe: (mission: FamilyMission, answer: ObservationAnswer) => Promise<boolean>;
  finish: (mission: FamilyMission) => Promise<boolean>;
};

/** Today's tasks. */
export function TodayCard({
  today,
  child,
  state,
  missions,
  nameShown,
  meta,
  observe,
  finish,
}: TodayCardProps) {
  const { dict, locale } = useI18n();
  const t = dict.dashboard;
  const tasks = dict.familyTasks;
  return (
    <article aria-labelledby="today-tasks" className={CARD}>
      <CardHeader
        id="today-tasks"
        icon={<ListChecksIcon />}
        title={t.todayTasks}
        sub={today.length > 0 ? plural(locale, today.length, t.todayTasksCount) : t.todayTasksSub}
        end={
          <Link to={childPage(locale, "tasks", child.id)} className={HOME_LINK}>
            {t.allTasks}
          </Link>
        }
      />
      {state.status === "ready" && today.length === 0 && (
        <p className="text-ink-muted">{missions.length === 0 ? tasks.emptyBody : t.allCaughtUp}</p>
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
    </article>
  );
}

type WaitingCardProps = {
  latestDay: Date;
  pending: FamilyMission[];
  latest: FamilyMission[];
  nameShown: string | undefined;
  meta: (mission: FamilyMission) => string;
  observe: (mission: FamilyMission, answer: ObservationAnswer) => Promise<boolean>;
  finish: (mission: FamilyMission) => Promise<boolean>;
  showRest: boolean;
  rest: FamilyMission[];
  setShowRest: Dispatch<SetStateAction<boolean>>;
  restDay: Date | undefined;
};

/** The tasks still open. */
export function WaitingCard({
  latestDay,
  pending,
  latest,
  nameShown,
  meta,
  observe,
  finish,
  showRest,
  rest,
  setShowRest,
  restDay,
}: WaitingCardProps) {
  const { dict, locale } = useI18n();
  const tasks = dict.familyTasks;
  const weekday = (date: Date) => formatDate(locale, date, { weekday: "long" });
  return (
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
                ? plural(locale, rest.length, tasks.moreFrom).replace("{day}", weekday(restDay))
                : plural(locale, rest.length, tasks.moreEarlier)}
            </button>
          )}
    </article>
  );
}
