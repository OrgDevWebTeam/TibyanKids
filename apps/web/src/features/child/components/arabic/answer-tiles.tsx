import { type KeyboardEvent, useRef, useState } from "react";
import { CheckGlyph, CloseGlyph } from "@/features/child/components/lesson/story-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ArabicChoice } from "@/features/child/api/arabic-api";
import { shuffled } from "@/features/child/utils/arabic-lesson";

export type AnswerMark = "selected" | "correct" | "wrong";

type AnswerTilesProps = {
  labelledBy: string;
  choices: readonly ArabicChoice[];
  /** The tapped choice and what the API said of it. */
  answer?: { id: string; mark: AnswerMark };
  onAnswer: (id: string) => void;
  /** The pet is speaking or the question's sound plays: no tile can be chosen yet. */
  locked?: boolean;
};

/**
 * The answers as Learning/Word tiles: a radio group of 2 to 4, in a new order on every load. The
 * arrow keys move between them, Enter or Space chooses. A wrong one locks nothing.
 */
export function AnswerTiles({
  labelledBy,
  choices,
  answer,
  onAnswer,
  locked = false,
}: AnswerTilesProps) {
  const { locale } = useI18n();
  const [tiles] = useState(() => shuffled(choices));
  const [focused, setFocused] = useState(0);
  const group = useRef<HTMLDivElement>(null);
  const busy = locked || answer?.mark === "selected" || answer?.mark === "correct";

  const move = (event: KeyboardEvent) => {
    const forward = locale === "ar" ? "ArrowLeft" : "ArrowRight";
    const back = locale === "ar" ? "ArrowRight" : "ArrowLeft";
    let by = 0;
    if (event.key === forward || event.key === "ArrowDown") by = 1;
    else if (event.key === back || event.key === "ArrowUp") by = -1;
    if (by === 0) return;
    event.preventDefault();
    const next = (focused + by + tiles.length) % tiles.length;
    group.current?.querySelectorAll<HTMLElement>('[role="radio"]')[next]?.focus();
  };

  return (
    <div
      ref={group}
      role="radiogroup"
      aria-labelledby={labelledBy}
      className={tiles.length > 3 ? "mp-answers has-four" : "mp-answers"}
    >
      {tiles.map((choice, index) => {
        const mark = answer?.id === choice.id ? answer.mark : undefined;
        return (
          <button
            key={choice.id}
            type="button"
            role="radio"
            dir="auto"
            aria-checked={mark !== undefined}
            aria-disabled={busy}
            tabIndex={index === focused ? 0 : -1}
            className={`mp-answer ap-answer ${mark ? `is-${mark}` : ""}`}
            onFocus={() => setFocused(index)}
            onKeyDown={move}
            onClick={() => {
              if (!busy) onAnswer(choice.id);
            }}
          >
            <span className="mp-answer-word">{choice[locale]}</span>
            {mark && (
              <span aria-hidden="true" className="ap-badge">
                {mark === "wrong" ? <CloseGlyph /> : <CheckGlyph />}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
