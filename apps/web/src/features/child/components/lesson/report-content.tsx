import { AlertBanner, Button } from "@tibyan/ui";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { CloseGlyph } from "./story-icons";
import { videoTime } from "@/features/child/utils/story-place";
import { reportStory } from "@/features/child/api/story-planet-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";

/** With the time under it, the report stays within the API's 500 characters. */
const PROBLEM_MAX = 400;
const WHEN_MAX = 90;

type ReportContentProps = {
  storyId: string;
  /** The second of the video the child paused at. */
  pausedAt: number;
  /** After ✕, Cancel, a tap on the scrim, Escape or "Back to the story". */
  onClose: () => void;
  /** A Faith or Manners lesson's video says "lesson" where a story's says "story". */
  lesson?: boolean;
};

/**
 * "Report content" (CW/Report content sheet): over the paused story, what was wrong and when it
 * showed, then the thank-you. Submit waits for the problem.
 */
export function ReportContent({ storyId, pausedAt, onClose, lesson = false }: ReportContentProps) {
  const { dict } = useI18n();
  const story = dict.storyPlanet.report;
  const t = lesson
    ? {
        ...story,
        already: story.alreadyLesson,
        thanksBody: story.thanksLesson,
        back: story.backLesson,
      }
    : story;
  const dialog = useRef<HTMLDialogElement>(null);
  const thanks = useRef<HTMLHeadingElement>(null);
  const [problem, setProblem] = useState("");
  const [when, setWhen] = useState(() => t.whenValue.replace("{time}", videoTime(pausedAt)));
  const [step, setStep] = useState<"form" | "sending" | "failed" | "sent" | "already">("form");
  const id = useId();
  const done = step === "sent" || step === "already";

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  useEffect(() => {
    if (done) thanks.current?.focus();
  }, [done]);

  const close = () => dialog.current?.close();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const session = getSession();
    if (!problem.trim() || step === "sending" || session.status !== "signed-in") return;
    setStep("sending");
    const result = await reportStory(session.token, storyId, problem, when);
    if (result.ok) setStep("sent");
    // One open report for each person and story: the team still has the first one.
    else setStep(result.error.kind === "conflict" ? "already" : "failed");
  };

  const closeButton = (
    <button type="button" aria-label={t.close} className="sp-sheet-close" onClick={close}>
      <CloseGlyph className="size-6" />
    </button>
  );

  return (
    // A tap on the scrim lands on the dialog itself, outside its content. Escape closes it too.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={dialog}
      aria-labelledby={`${id}-title`}
      className={done ? "sp-sheet is-sent" : "sp-sheet"}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      {done ? (
        <div className="sp-sheet-body">
          <div className="sp-sheet-head">
            <span className="sp-sheet-badge">
              <svg viewBox="0 0 24 24" aria-hidden="true" className="sp-sheet-check">
                <circle cx="12" cy="12" r="10" />
                <path d="m9 12 2 2 4-4" />
              </svg>
            </span>
            {closeButton}
          </div>
          <h2 ref={thanks} tabIndex={-1} id={`${id}-title`} className="sp-sheet-title">
            {t.thanksTitle}
          </h2>
          <p className="sp-sheet-text">{step === "already" ? t.already : t.thanksBody}</p>
          <div className="sp-sheet-actions">
            <Button onClick={close}>{t.back}</Button>
          </div>
        </div>
      ) : (
        <form className="sp-sheet-body" onSubmit={(event) => void submit(event)}>
          <div className="sp-sheet-head">
            <h2 id={`${id}-title`} className="sp-sheet-title">
              {t.title}
            </h2>
            {closeButton}
          </div>
          <p className="sp-sheet-text">{t.body}</p>
          <div className="sp-fields">
            <div className="sp-field">
              <label htmlFor={`${id}-problem`}>{t.problem}</label>
              <input
                id={`${id}-problem`}
                value={problem}
                maxLength={PROBLEM_MAX}
                placeholder={t.problemPlaceholder}
                aria-describedby={`${id}-problem-hint`}
                autoComplete="off"
                onChange={(event) => setProblem(event.target.value)}
              />
              <p id={`${id}-problem-hint`}>{t.problemHint}</p>
            </div>
            <div className="sp-field">
              <label htmlFor={`${id}-when`}>{t.when}</label>
              <input
                id={`${id}-when`}
                value={when}
                maxLength={WHEN_MAX}
                aria-describedby={`${id}-when-hint`}
                autoComplete="off"
                onChange={(event) => setWhen(event.target.value)}
              />
              <p id={`${id}-when-hint`}>{t.whenHint}</p>
            </div>
          </div>
          {step === "failed" && <AlertBanner tone="danger">{t.failed}</AlertBanner>}
          <div className="sp-sheet-actions">
            <Button variant="ghost" onClick={close}>
              {t.cancel}
            </Button>
            <Button type="submit" disabled={!problem.trim() || step === "sending"}>
              {t.submit}
            </Button>
          </div>
        </form>
      )}
    </dialog>
  );
}
