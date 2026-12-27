import { useId } from "react";
import type { Locale } from "@/shared/i18n/config";
import { missionWords } from "@/shared/api/missions-api";
import { ClockGlyph, SparklesGlyph, ZapGlyph, CircleCheckGlyph } from "./task-glyphs";
import {
  StatusChip,
  LinkedNote,
  SuggestionLine,
  StoryNote,
  SuggestionDone,
  nameLine,
} from "./task-parts";
import { type ObserveProps, useObservation, ObservationFields } from "./task-observation";

type TaskRowProps = ObserveProps & {
  locale: Locale;
  /** The line under the title: the domain, and for a done task the answer, or the day. */
  meta: string;
  headingLevel?: 3 | 4;
  /** Shown when the family has several children. */
  childName?: string;
  /**
   * Family Tasks' Pending observations: a clock by the title, then the observation, with no frame,
   * status or tip.
   */
  plain?: boolean;
};

/**
 * A task on the dashboard home (Today's tasks and Pending observations): a short row when done,
 * and the open task with its tip and the one-tap observation (no confirm button in the design).
 */
export function TaskRow({
  t,
  locale,
  mission,
  onObserve,
  onFinish,
  meta,
  headingLevel = 4,
  childName,
  plain,
}: TaskRowProps) {
  const id = useId();
  const Heading = `h${headingLevel}` as const;
  const observation = useObservation({ mission, onObserve });
  const isOpen = mission.status === "pending";
  const words = missionWords(mission, locale);
  const says = isOpen && (
    <>
      {words.task && (
        <p dir="auto" className="text-start text-sm leading-[22px] font-medium text-ink">
          {words.task}
        </p>
      )}
      {mission.story && <StoryNote t={t} locale={locale} story={mission.story} />}
    </>
  );

  const title = (
    <div className="flex min-w-0 flex-1 flex-col">
      {mission.forParent && <SuggestionLine t={t} />}
      <Heading id={`${id}-title`} dir="auto" className="text-start leading-6 font-bold text-ink">
        {words.title}
      </Heading>
      <span className="text-caption text-ink-muted">
        {[nameLine(t, childName), meta].filter(Boolean).join(" · ")}
      </span>
    </div>
  );

  if (plain && isOpen) {
    return (
      <article aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <ClockGlyph className="mt-0.5 size-5 text-link" />
          {title}
        </div>
        {says}
        {mission.link ? (
          <LinkedNote t={t} locale={locale} mission={mission} />
        ) : (
          <ObservationFields
            t={t}
            locale={locale}
            id={id}
            isOpen
            observation={observation}
            saveOnTap
          />
        )}
      </article>
    );
  }

  if (!isOpen) {
    return (
      <article aria-labelledby={`${id}-title`} className="flex items-center gap-3 rounded-2xl p-3">
        <CircleCheckGlyph
          className={`size-5 ${mission.status === "completed" ? "text-success" : "text-ink-muted"}`}
        />
        {title}
        <StatusChip t={t} status={mission.status} />
      </article>
    );
  }

  return (
    <article
      aria-labelledby={`${id}-title`}
      className="flex flex-col gap-3 rounded-2xl border-2 border-primary bg-background p-4"
    >
      <div className="flex items-start gap-2">
        <ZapGlyph className="mt-0.5 size-5 text-link" />
        {title}
        <StatusChip t={t} status={mission.status} short />
      </div>
      {says}
      {mission.description && mission.description !== words.task && (
        <p className="flex gap-2 text-caption text-ink-muted">
          <SparklesGlyph className="mt-0.5 size-4 text-link" />
          <span dir="auto" className="text-start">
            {formatTip(t.tip, mission.description)}
          </span>
        </p>
      )}
      {mission.forParent ? (
        <SuggestionDone t={t} mission={mission} onFinish={onFinish} />
      ) : mission.link ? (
        <LinkedNote t={t} locale={locale} mission={mission} />
      ) : (
        <ObservationFields
          t={t}
          locale={locale}
          id={id}
          isOpen
          observation={observation}
          saveOnTap
        />
      )}
    </article>
  );
}

/** "Tip: {tip}", with the tip's own words. */
function formatTip(template: string, tip: string): string {
  return template.replace("{tip}", tip);
}
