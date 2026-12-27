import { type Ref, useCallback, useEffect, useRef, useState } from "react";
import { type ArabicWord } from "@/features/child/api/arabic-api";
import { MicIcon, StopIcon, Volume2Icon } from "@/shared/components/dashboard-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiUrl } from "@/shared/api/client";
import { type ReadPhase, useReadAloud } from "@/features/child/hooks/use-read-aloud";

type ReadWordProps = {
  childId: string;
  word: ArabicWord;
  /** The pet has said "Let's spell this word": the spelling starts. */
  ready: boolean;
  /** The pet says lines (its bubble shows them), then `then`. */
  speak: (keys: string[], then?: () => void) => void;
  /** The word is done: read right, or read three times. */
  onDone: (xp: number) => void;
  headingRef: Ref<HTMLHeadingElement>;
  heading: string;
  recordLabel: string;
};

/** How long a letter stays lit when its recording is missing or cannot play. */
const LETTER_MS = 700;

/**
 * Plays one recording to its end; resolves also when it cannot play. `playing` holds it meanwhile,
 * so a newer spelling (or leaving the word) can stop it at once.
 */
function play(url: string | undefined, playing: { current: HTMLAudioElement | null }) {
  if (!url) return new Promise<void>((resolve) => setTimeout(resolve, LETTER_MS));
  return new Promise<void>((resolve) => {
    const audio = new Audio(url.startsWith("/") ? apiUrl(url) : url);
    playing.current = audio;
    audio.onended = () => resolve();
    audio.onerror = () => resolve();
    audio.onpause = () => resolve();
    audio.play().catch(() => setTimeout(resolve, LETTER_MS));
  });
}

/**
 * The words level's reading (FR-ARB-002): each letter lights up while its name is said (Ismail's
 * recordings), then the pet says the whole word, and the child reads it; the AI word check says
 * whether it was the word. Three tries, then the next word.
 */
export function ReadWord({
  childId,
  word,
  ready,
  speak,
  onDone,
  headingRef,
  heading,
  recordLabel,
}: ReadWordProps) {
  /** The letter being said (from 0), or -1. */
  const [lit, setLit] = useState(-1);
  /** Each spelling moves this on, so an older one stops lighting letters. */
  const spelling = useRef(0);
  /** The letter's recording playing now, if any. */
  const playing = useRef<HTMLAudioElement | null>(null);
  /** Stops the spelling: its letters stop lighting and its recording stops. */
  const stopSpelling = useCallback(() => {
    spelling.current += 1;
    playing.current?.pause();
    playing.current = null;
  }, []);
  const reading = useReadAloud({
    childId,
    stage: "words",
    code: word.code,
    triesBefore: word.tries,
    speak,
    nextLine: "arabic-word-next",
    itemLine: `word-${word.code}`,
    onDone,
  });
  const { setPhase } = reading;

  useEffect(() => stopSpelling, [stopSpelling]);

  /** Spells the word by its letters' names, then the pet says it and asks the child to read. */
  const spell = useCallback(async () => {
    stopSpelling();
    const mine = spelling.current;
    setPhase("listening");
    for (const [index, letter] of word.letters.entries()) {
      if (mine !== spelling.current) return;
      setLit(index);
      await play(letter.nameAudioUrl, playing);
    }
    if (mine !== spelling.current) return;
    setLit(-1);
    speak([`word-${word.code}`, "arabic-read-word"], () => {
      if (mine === spelling.current) setPhase("turn");
    });
  }, [word, speak, setPhase, stopSpelling]);

  useEffect(() => {
    if (ready) void spell();
  }, [ready, spell]);

  return (
    <div className="ap-lesson is-word">
      <h1 ref={headingRef} tabIndex={-1} className="ap-prompt">
        {heading}
      </h1>
      <p lang="ar" dir="rtl" className="ap-spelling" aria-hidden="true">
        {word.letters.map((letter, index) => (
          <span
            key={index}
            className={[
              "ap-spelled",
              index === lit ? "is-lit" : "",
              reading.marks.letters.includes(index) ? "is-wrong" : "",
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {letter.letter}
          </span>
        ))}
      </p>
      <p lang="ar" dir="rtl" className="ap-read-word">
        {word.word}
      </p>
      <ReadControls
        phase={reading.phase}
        recordLabel={recordLabel}
        onHearAgain={() => void spell()}
        onRecord={() => {
          stopSpelling();
          setLit(-1);
          void reading.record();
        }}
        onStop={() => void reading.stop()}
      />
    </div>
  );
}

type ReadControlsProps = {
  phase: ReadPhase;
  recordLabel: string;
  onHearAgain: () => void;
  onRecord: () => void;
  onStop: () => void;
};

/** "Hear it again" and "Read it aloud" (or "Stop"): usable on the child's turn only. */
export function ReadControls({
  phase,
  recordLabel,
  onHearAgain,
  onRecord,
  onStop,
}: ReadControlsProps) {
  const { dict } = useI18n();
  const t = dict.arabicPlanet;
  const recording = phase === "recording";
  return (
    <div className="ap-word-controls">
      <button
        type="button"
        className="ap-word-control"
        disabled={phase !== "turn"}
        onClick={onHearAgain}
      >
        <Volume2Icon className="ap-word-glyph" />
        {t.hearAgain}
      </button>
      <button
        type="button"
        className={recording ? "ap-word-control is-recording" : "ap-word-control"}
        disabled={phase !== "turn" && !recording}
        onClick={recording ? onStop : onRecord}
      >
        {recording ? <StopIcon className="ap-word-glyph" /> : <MicIcon className="ap-word-glyph" />}
        {recording ? t.stopRecording : recordLabel}
      </button>
    </div>
  );
}
