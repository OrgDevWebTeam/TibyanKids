import type { ReactNode } from "react";
import type { LessonStep } from "@/features/child/utils/arabic-lesson";
import { type useI18n } from "@/shared/i18n/locale-data";
import { AudioButton } from "@/features/child/components/arabic/audio-button";

/** What the pet says when a step opens; the step's sound plays after it. */
export const STEP_LINES: Record<LessonStep["kind"], string> = {
  meet: "arabic-meet",
  question: "arabic-hear",
  trace: "arabic-trace",
  word: "arabic-spell",
  sentence: "arabic-sentence",
  meaning: "arabic-meaning",
};

/** What a step of the lesson is called. */
export function stepName(step: LessonStep, t: ReturnType<typeof useI18n>["dict"]["arabicPlanet"]) {
  if (step.kind === "meet") return t.meetPanel.replace("{letter}", step.letter.letter);
  if (step.kind === "word") return t.readPanel.replace("{word}", step.word.word);
  if (step.kind === "sentence") return t.sentencePanel;
  if (step.kind === "question") return t.question;
  if (step.kind === "trace") return t.tracePanel.replace("{letter}", step.letter.letter);
  return t.meaning;
}

/** The sound a step plays after the pet: a letter's name then its sound, or the question's. */
export function stepSound(step: LessonStep): string[] | undefined {
  let urls: (string | null | undefined)[] = [];
  if (step.kind === "meet") urls = [step.letter.nameAudioUrl, step.letter.audioUrl];
  else if (step.kind === "trace") urls = [step.letter.audioUrl];
  else if (step.kind === "question") urls = [step.question.audioUrl];
  else if (step.kind === "meaning") urls = [step.item.audioUrl];
  const found = urls.filter((url): url is string => Boolean(url));
  return found.length > 0 ? found : undefined;
}

type StepHeadingProps = {
  /** The step's sound, or sounds said one after the other; none for a step without. */
  audioUrl?: string[];
  /** The pet has spoken: the sound plays by itself. */
  start: boolean;
  /** The pet is speaking: Play waits. */
  locked: boolean;
  onPlaying: (playing: boolean) => void;
  onHeard: () => void;
  children: ReactNode;
};

/** The step's yellow sound button, when it has a sound, and its words. */
export function StepHeading({ audioUrl, children, ...sound }: StepHeadingProps) {
  return (
    <div className="ap-heading">
      {audioUrl && <AudioButton src={audioUrl.length === 1 ? audioUrl[0]! : audioUrl} {...sound} />}
      {children}
    </div>
  );
}
