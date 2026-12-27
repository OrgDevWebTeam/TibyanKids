import { Skeleton } from "@tibyan/ui";
import { useEffect, useState } from "react";
import { fill } from "@/shared/utils/auth-rules";
import { RocketIcon } from "@/shared/components/dashboard-icons";
import { type FamilyMission } from "@/shared/api/missions-api";
import { TaskRow } from "./task-row";
import { type useChildMissions } from "@/features/parent/hooks/use-child-missions";
import { getWeeklyInsight, type RecommendedAction } from "@/features/parent/utils/weekly-insights";
import { type Locale } from "@/shared/i18n/config";
import { plural } from "@/shared/i18n/format";
import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

// "Recommended actions" on Family tasks (Figma "Parent Dashboard", section 4, where the box stood on
// the weekly report): what the parents can do with their child. First the family tasks suggested for
// the day, each with "Mark as done", then the ideas of the last weekly report. The ideas are only
// read: the design's "Add to family tasks" is left out, as parents do not add tasks (Osama, 24/12).

type Missions = ReturnType<typeof useChildMissions>;

type Props = {
  childId: string;
  childName: string;
  /** The family tasks suggested to the parents. */
  tasks: FamilyMission[];
  /** This week has the report's ideas too; another week only its own family tasks. */
  current: boolean;
  /** The child's name over each task, when the family has several children. */
  nameShown?: string;
  onObserve: Missions["observe"];
  onFinish: Missions["finish"];
};

/** The last weekly report's ideas; undefined while they load, none when they cannot be read. */
function useIdeas(childId: string, wanted: boolean): RecommendedAction[] | undefined {
  const [ideas, setIdeas] = useState<RecommendedAction[]>();
  useEffect(() => {
    const session = getSession();
    if (!wanted || session.status !== "signed-in") return;
    let live = true;
    void getWeeklyInsight(session.token, childId).then((insight) => {
      if (live) setIdeas((insight.ok && insight.data?.recommendedActions) || []);
    });
    return () => {
      live = false;
    };
  }, [childId, wanted]);
  return wanted ? ideas : [];
}

/** What the family can do next. */
export function RecommendedActions({
  childId,
  childName,
  tasks,
  current,
  nameShown,
  onObserve,
  onFinish,
}: Props) {
  const { dict, locale } = useI18n();
  const t = dict.familyTasks;
  const ideas = useIdeas(childId, current);
  if (!current && tasks.length === 0) return null;

  return (
    <section
      aria-labelledby="recommended-actions"
      className="flex flex-col gap-4 rounded-button border-2 border-primary bg-surface p-6 shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]"
    >
      <div className="flex items-center gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-link">
          <RocketIcon className="size-5" />
        </span>
        <div className="flex min-w-0 flex-col">
          <h2 id="recommended-actions" className="text-lg leading-6 font-bold text-ink">
            {t.recommended.title}
          </h2>
          {current && (
            <p className="text-sm leading-5 font-medium text-ink-muted">
              {fill(t.recommended.hint, { name: `\u2068${childName}\u2069` })}
            </p>
          )}
        </div>
      </div>

      {tasks.map((mission) => (
        <TaskRow
          key={mission.id}
          t={t}
          locale={locale}
          mission={mission}
          childName={nameShown}
          meta=""
          headingLevel={3}
          onObserve={onObserve}
          onFinish={onFinish}
        />
      ))}

      {!ideas && <Skeleton className="h-16 w-full" />}
      {ideas && ideas.length > 0 && (
        <ul className="flex flex-col gap-3">
          {ideas.map((idea) => (
            <li
              key={idea.contentId}
              className="flex flex-col gap-0.5 rounded-2xl bg-background px-4 py-3"
            >
              <span dir="auto" className="text-start leading-6 font-bold text-ink">
                {idea[locale]}
              </span>
              <span className="text-sm leading-5 font-medium text-ink-muted empty:hidden">
                {ideaDetails(t, locale, idea)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {ideas?.length === 0 && tasks.length === 0 && (
        <p className="leading-6 font-medium text-ink-muted">{t.recommended.empty}</p>
      )}
    </section>
  );
}

/** "5 min · Arabic", or what the API knows of it. */
function ideaDetails(
  t: Dictionary["familyTasks"],
  locale: Locale,
  { minutes, domain }: RecommendedAction,
): string {
  return [
    minutes !== null && plural(locale, minutes, t.recommended.minutes),
    domain && domain in t.domains && t.domains[domain as keyof typeof t.domains],
  ]
    .filter(Boolean)
    .join(" · ");
}
