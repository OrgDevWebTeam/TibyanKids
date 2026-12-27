import { Button } from "@tibyan/ui";
import { useId } from "react";
import type { Locale } from "@/shared/i18n/config";
import { canAddNote, type FamilyMission, missionWords } from "@/shared/api/missions-api";
import type { AddNoteResult } from "@/features/parent/hooks/use-child-missions";
import { SparklesGlyph } from "./task-glyphs";
import {
  StatusChip,
  LateNote,
  LinkedNote,
  SuggestionLine,
  StoryNote,
  SuggestionDone,
  nameLine,
} from "./task-parts";
import { type ObserveProps, useObservation, ObservationFields } from "./task-observation";

// The design's family task (Figma "Parent Dashboard"): PD/Family task card on Family Tasks, and
// the shorter rows of Today's tasks and Pending observations on the dashboard home. Both carry
// PD/Observation (P03): "How did it go?" with three one-tap answers and an optional note.

type TaskCardProps = ObserveProps & {
  locale: Locale;
  /** Adds the one note a done task still takes, for 24 hours after the answer. */
  onAddNote?: (mission: FamilyMission, note: string) => Promise<AddNoteResult>;
  /** Shown when the family has several children. */
  childName?: string;
  /** The title's heading level, so the page outline stays correct (h3 by default). */
  headingLevel?: 3 | 4;
};

/** PD/Family task card: the time chip, status, title, the parent tip and the observation. */
export function TaskCard({
  t,
  locale,
  mission,
  onObserve,
  onFinish,
  onAddNote,
  childName,
  headingLevel = 3,
}: TaskCardProps) {
  const id = useId();
  const Heading = `h${headingLevel}` as const;
  const observation = useObservation({ mission, onObserve });
  const isOpen = mission.status === "pending";
  const notes = [mission.observation?.note, mission.additionalNote].filter(Boolean);
  const words = missionWords(mission, locale);
  const tip = mission.description !== words.task && mission.description;

  return (
    <article
      aria-labelledby={`${id}-title`}
      className={[
        "flex flex-col gap-4 rounded-button bg-surface p-6",
        // Open: border/selected and Elevation/2; otherwise border/subtle and Elevation/1.
        isOpen
          ? "border-2 border-primary shadow-[0_4px_12px_-2px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]"
          : "border border-line shadow-[0_1px_3px_color-mix(in_srgb,var(--tibyan-shadow)_10%,transparent)]",
      ].join(" ")}
    >
      {/* The title with the status beside it; no time chip, as in the design (Osama, 14/12). The
          task's own words may be in another language than the page, so they keep theirs. */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          {childName && (
            <span className="text-caption font-bold text-link">{nameLine(t, childName)}</span>
          )}
          {mission.forParent && <SuggestionLine t={t} />}
          <Heading
            id={`${id}-title`}
            dir="auto"
            className="text-start text-lg leading-6 font-bold text-ink"
          >
            {words.title}
          </Heading>
        </div>
        <StatusChip t={t} status={mission.status} />
      </div>
      {words.task && (
        <p dir="auto" className="text-start leading-6 font-medium text-ink">
          {words.task}
        </p>
      )}
      {mission.story && <StoryNote t={t} locale={locale} story={mission.story} />}
      {tip && (
        <div className="flex gap-2 rounded-2xl bg-secondary/60 p-3">
          <SparklesGlyph className="mt-1 size-4 text-link" />
          <div className="flex min-w-0 flex-col">
            <span className="leading-6 font-bold text-link">{t.parentTip}</span>
            <p dir="auto" className="text-start text-sm leading-[22px] font-medium text-ink">
              {tip}
            </p>
          </div>
        </div>
      )}

      {mission.status === "expired" && !mission.observation ? (
        <p className="text-ink-muted">{t.endedBody}</p>
      ) : mission.forParent ? (
        <SuggestionDone t={t} mission={mission} onFinish={onFinish} />
      ) : mission.link ? (
        <LinkedNote t={t} locale={locale} mission={mission} />
      ) : (
        <ObservationFields
          t={t}
          locale={locale}
          id={id}
          isOpen={isOpen}
          observation={observation}
        />
      )}

      {!isOpen && notes.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-caption font-bold text-ink-muted">{t.yourNote}</span>
          {notes.map((note, index) => (
            <p key={index} dir="auto" className="text-start text-ink">
              {note}
            </p>
          ))}
        </div>
      )}

      {onAddNote && canAddNote(mission, new Date()) && (
        <LateNote t={t} locale={locale} id={id} onSave={(note) => onAddNote(mission, note)} />
      )}

      {isOpen && !mission.link && !mission.forParent && (
        <Button
          className="self-start"
          loading={observation.state === "saving"}
          onClick={() => void observation.save(observation.choice)}
        >
          {observation.state === "saving" ? t.saving : t.confirm}
        </Button>
      )}
    </article>
  );
}
