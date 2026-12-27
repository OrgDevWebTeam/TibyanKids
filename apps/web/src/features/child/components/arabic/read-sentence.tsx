import { AlertBanner } from "@tibyan/ui";
import { type Ref, useCallback, useEffect, useId, useRef, useState } from "react";
import {
  type ArabicSentence,
  type FilledSentence,
  answerArabic,
} from "@/features/child/api/arabic-api";
import { useI18n } from "@/shared/i18n/locale-data";
import { getSession } from "@/shared/session/session-store";
import { type AnswerMark, AnswerTiles } from "./answer-tiles";
import { ReadControls } from "./read-word";
import { useReadAloud } from "@/features/child/hooks/use-read-aloud";

type ReadSentenceProps = {
  childId: string;
  sentence: ArabicSentence;
  /** The pet has said what to do: the child may choose, or the pet reads the sentence. */
  ready: boolean;
  /** The pet is speaking: the gap's words wait. */
  speaking: boolean;
  /** The pet says lines (its bubble shows them), then `then`. */
  speak: (keys: string[], then?: () => void) => void;
  /** The sentence is done: read right, or read three times. */
  onDone: (xp: number) => void;
  headingRef: Ref<HTMLHeadingElement>;
  /** "Read the sentence", once its gap is filled. */
  readHeading: string;
  recordLabel: string;
};

/**
 * The sentences level: the child taps the word that fills the sentence's gap (retry until right,
 * the API marks it), then the pet reads the whole sentence and the child reads it; the AI sentence
 * check says whether every word was read. Three tries, then the next sentence. A sentence already
 * read on another visit opens with its gap filled.
 */
export function ReadSentence({
  childId,
  sentence,
  ready,
  speaking,
  speak,
  onDone,
  headingRef,
  readHeading,
  recordLabel,
}: ReadSentenceProps) {
  const { dict, locale } = useI18n();
  const [filled, setFilled] = useState<FilledSentence | undefined>(() =>
    sentence.sentence && sentence.en ? { sentence: sentence.sentence, en: sentence.en } : undefined,
  );
  const [answer, setAnswer] = useState<{ id: string; mark: AnswerMark }>();
  const [failed, setFailed] = useState(false);
  /** The XP the gap gave, added to the reading's. */
  const gapXp = useRef(0);
  /** The answer not saved yet and its id: sent again after a failure, it is still one step. */
  const attempt = useRef<{ choice: string; id: string } | null>(null);
  const alive = useRef(true);
  const questionId = useId();
  const reading = useReadAloud({
    childId,
    stage: "sentences",
    code: sentence.code,
    triesBefore: sentence.tries,
    speak,
    nextLine: "arabic-sentence-next",
    itemLine: `sentence-${sentence.code}`,
    onDone: (xp) => onDone(gapXp.current + xp),
  });
  const { setPhase } = reading;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  /** The pet reads the whole sentence (its own clip), then it is the child's turn. */
  const sayIt = useCallback(
    (keys: string[]) => {
      setPhase("listening");
      speak(keys, () => {
        if (alive.current) setPhase("turn");
      });
    },
    [speak, setPhase],
  );

  // Opened with its gap filled: the pet reads it once it has said what to do.
  const filledAtStart = useRef(filled !== undefined);
  useEffect(() => {
    if (ready && filledAtStart.current) {
      sayIt([`sentence-${sentence.code}`, "arabic-read-sentence"]);
    }
  }, [ready, sayIt, sentence.code]);

  const choose = async (choice: string) => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setAnswer({ id: choice, mark: "selected" });
    setFailed(false);
    if (attempt.current?.choice !== choice) attempt.current = { choice, id: crypto.randomUUID() };
    const result = await answerArabic(
      session.token,
      childId,
      "questions",
      sentence.question.code,
      choice,
      attempt.current.id,
    );
    if (!alive.current) return;
    if (!result.ok) {
      setAnswer(undefined);
      setFailed(true);
      return;
    }
    attempt.current = null;
    setAnswer({ id: choice, mark: result.data.correct ? "correct" : "wrong" });
    if (!result.data.correct || !result.data.filled) {
      speak(["arabic-try-again"]);
      return;
    }
    gapXp.current = result.data.xp;
    setFilled(result.data.filled);
    sayIt(["arabic-well-done", `sentence-${sentence.code}`, "arabic-read-sentence"]);
  };

  const shown = filled ? filled.sentence.split(" ") : sentence.words;
  return (
    <div className="ap-lesson is-sentence">
      <h1 ref={headingRef} tabIndex={-1} id={questionId} className="ap-prompt">
        {filled ? readHeading : sentence.question.prompt[locale]}
      </h1>
      <p lang="ar" dir="rtl" className="ap-sentence">
        {shown.map((word, at) =>
          at === sentence.gap ? (
            <span
              key={at}
              className={
                filled
                  ? `ap-gap is-filled${reading.marks.words.includes(at) ? "is-wrong" : ""}`
                  : "ap-gap"
              }
            >
              {word ?? <span className="sr-only">{dict.arabicPlanet.gap}</span>}
            </span>
          ) : (
            <span key={at} className={reading.marks.words.includes(at) ? "is-wrong" : undefined}>
              {word}
            </span>
          ),
        )}
      </p>
      {filled && locale === "en" && <p className="ap-sentence-meaning">{filled.en}</p>}
      {filled ? (
        <ReadControls
          phase={reading.phase}
          recordLabel={recordLabel}
          onHearAgain={() => sayIt([`sentence-${sentence.code}`])}
          onRecord={() => void reading.record()}
          onStop={() => void reading.stop()}
        />
      ) : (
        <AnswerTiles
          labelledBy={questionId}
          choices={sentence.question.choices}
          answer={answer}
          locked={!ready || speaking}
          onAnswer={(id) => void choose(id)}
        />
      )}
      {failed && <AlertBanner tone="danger">{dict.story.saveFailed}</AlertBanner>}
    </div>
  );
}
