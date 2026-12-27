import type { Dispatch, SetStateAction } from "react";
import type { ObservationAnswer, AddNoteResult } from "@/features/parent/hooks/use-child-missions";
import { EyeIcon } from "@/shared/components/dashboard-icons";
import { stillOpen } from "@/shared/utils/mission-day";
import type { FamilyMission } from "@/shared/api/missions-api";
import { TaskCard } from "@/features/parent/components/task-card";
import { TaskRow } from "@/features/parent/components/task-row";
import { formatDate, formatNumber, plural } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { HOME_LINK } from "@/features/parent/components/home-card";
import { CARD } from "@/features/parent/components/task-week";

type PendingTasksProps = {
  pendingSub: string;
  pending: FamilyMission[];
  showRest: boolean;
  latest: FamilyMission[];
  nameShown: string | undefined;
  pendingMeta: (mission: FamilyMission) => string;
  observe: (mission: FamilyMission, answer: ObservationAnswer) => Promise<boolean>;
  finish: (mission: FamilyMission) => Promise<boolean>;
  rest: FamilyMission[];
  setShowRest: Dispatch<SetStateAction<boolean>>;
  restDay: Date | undefined;
};

/** The tasks still open. */
export function PendingTasks({
  pendingSub,
  pending,
  showRest,
  latest,
  nameShown,
  pendingMeta,
  observe,
  finish,
  rest,
  setShowRest,
  restDay,
}: PendingTasksProps) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks;
  const weekday = (date: Date) => formatDate(locale, date, { weekday: "long" });
  return (
    <section aria-labelledby="pending-observations" className={`flex flex-col gap-4 ${CARD}`}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-link">
          <EyeIcon />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 id="pending-observations" className="text-lg leading-6 font-bold text-ink">
            {t.pendingTitle}
          </h2>
          <p className="text-caption text-ink-muted">{pendingSub}</p>
        </div>
        <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-warning-tint px-2 py-1 text-caption leading-none font-extrabold text-warning">
          {formatNumber(locale, stillOpen(pending))}
        </span>
      </div>
      {(showRest ? pending : latest).map((mission) => (
        <TaskRow
          key={mission.id}
          t={t}
          locale={locale}
          mission={mission}
          childName={nameShown}
          meta={pendingMeta(mission)}
          headingLevel={3}
          onObserve={observe}
          onFinish={finish}
          plain
        />
      ))}
      {!showRest && rest.length > 0 && (
        <div className="border-t border-line pt-4">
          <button
            type="button"
            aria-expanded={false}
            onClick={() => setShowRest(true)}
            className={HOME_LINK}
          >
            {restDay
              ? plural(locale, rest.length, t.moreFrom).replace("{day}", weekday(restDay))
              : plural(locale, rest.length, t.moreEarlier)}
          </button>
        </div>
      )}
    </section>
  );
}

type TodayTasksProps = {
  today: FamilyMission[];
  nameShown: string | undefined;
  observe: (mission: FamilyMission, answer: ObservationAnswer) => Promise<boolean>;
  finish: (mission: FamilyMission) => Promise<boolean>;
  addNote: (mission: FamilyMission, note: string) => Promise<AddNoteResult>;
};

/** The tasks of today. */
export function TodayTasks({ today, nameShown, observe, finish, addNote }: TodayTasksProps) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks;
  return (
    <section aria-labelledby="tasks-today" className="flex flex-col gap-4">
      <h2 id="tasks-today" className="leading-6 font-bold text-ink-muted">
        {t.todayHeading}
      </h2>
      {today.length === 0 && (
        <p className={`${CARD} leading-6 font-medium text-ink-muted`}>{t.todayEmpty}</p>
      )}
      {/* In the day's order, as in the design: the morning's first. */}
      {[...today]
        .sort((one, other) => one.assignedAt.localeCompare(other.assignedAt))
        .map((mission) => (
          <TaskCard
            key={mission.id}
            t={t}
            locale={locale}
            mission={mission}
            childName={nameShown}
            onObserve={observe}
            onFinish={finish}
            onAddNote={addNote}
          />
        ))}
    </section>
  );
}
