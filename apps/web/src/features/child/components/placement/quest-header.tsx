import { CloseIcon } from "@/shared/components/dashboard-icons";
import type { PlacementStep, PlacementTrack } from "@/shared/api/placement-api";
import { QuestPlanet } from "@/features/child/components/placement/quest-planet";
import { formatTemplate } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";

const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

// The progress fill is the subject's colour: world/planet/arabic and world/planet/quran.
const SUBJECT_FILL: Record<PlacementTrack, string> = {
  arabic: "bg-[#ffc53d]",
  quran: "bg-[#7c5cff]",
};

type QuestHeaderProps = {
  exit: () => void;
  step: number;
  steps: PlacementStep[];
  track: PlacementTrack;
  progress: number;
};

/** The way out, and how far the test is. */
export function QuestHeader({ exit, step, steps, track, progress }: QuestHeaderProps) {
  const { dict, locale } = useI18n();
  const t = dict.placement;
  return (
    <header className="flex items-center gap-3 tablet:gap-4">
      <button
        type="button"
        onClick={exit}
        aria-label={dict.childMode.exit}
        className={`grid size-10 shrink-0 place-items-center rounded-full tablet:size-11 desktop:size-12 ${GLASS} ${FOCUS_RING}`}
      >
        <CloseIcon className="size-6" />
      </button>
      <div
        className={`flex min-w-0 flex-1 flex-col gap-0.5 rounded-full px-3 py-2 tablet:gap-1 ${GLASS}`}
      >
        <div className="flex items-center justify-between gap-2">
          <span id="quiz-progress" className="text-sm leading-5 font-medium text-ink-muted">
            {t.progress}
          </span>
          <span
            dir="ltr"
            className="text-[15px] leading-[22px] font-bold text-ink tablet:text-base tablet:leading-6"
          >
            {formatTemplate(locale, t.count, { index: step, total: steps.length })}
          </span>
        </div>
        <div
          role="progressbar"
          aria-labelledby="quiz-progress"
          aria-valuemin={0}
          aria-valuemax={steps.length}
          aria-valuenow={step}
          className="h-1.5 overflow-hidden rounded-[3px] bg-[rgb(255_255_255/0.16)] tablet:h-2 tablet:rounded"
        >
          <span
            className={`block h-full rounded transition-[width] duration-300 ${SUBJECT_FILL[track]}`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
      <QuestPlanet track={track} />
    </header>
  );
}

// The section's glass: white at 3% with a 16% border (world/glass/fill and border).
export const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] backdrop-blur-md text-ink";
