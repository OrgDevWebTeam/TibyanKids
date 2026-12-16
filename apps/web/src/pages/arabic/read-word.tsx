import { type Ref, useCallback, useEffect, useRef, useState } from "react";
import { type ArabicWord, readWord } from "@/features/arabic/arabic-api";
import { type Reading, afterReading } from "@/features/arabic/read-word";
import { MicIcon, StopIcon, Volume2Icon } from "@/features/dashboard/dashboard-icons";
import { useRecorder } from "@/features/quran/use-recorder";
import { useI18n } from "@/i18n/locale-data";
import { apiUrl } from "@/lib/api/client";
import { getSession } from "@/lib/session/session-store";

type Phase = "spelling" | "turn" | "recording" | "checking" | "done";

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
/** The pet's last words on a word show this long at least, as the lesson's praise does. */
const PRAISE_MS = 1400;

/** Plays one recording to its end; resolves also when it cannot play. */
function play(url: string | undefined): Promise<void> {
  if (!url) return new Promise((resolve) => setTimeout(resolve, LETTER_MS));
  return new Promise((resolve) => {
    const audio = new Audio(url.startsWith("/") ? apiUrl(url) : url);
    audio.onended = () => resolve();
    audio.onerror = () => resolve();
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
  const { dict } = useI18n();
  const t = dict.arabicPlanet;
  const [phase, setPhase] = useState<Phase>("spelling");
  /** The letter being said (from 0), or -1. */
  const [lit, setLit] = useState(-1);
  const tries = useRef(word.tries);
  const alive = useRef(true);
  /** Each spelling moves this on, so an older one stops lighting letters. */
  const spelling = useRef(0);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      spelling.current += 1;
    };
  }, []);

  /** Spells the word by its letters' names, then the pet says it and asks the child to read. */
  const spell = useCallback(async () => {
    const mine = ++spelling.current;
    setPhase("spelling");
    for (const [index, letter] of word.letters.entries()) {
      if (mine !== spelling.current) return;
      setLit(index);
      await play(letter.nameAudioUrl);
    }
    if (mine !== spelling.current) return;
    setLit(-1);
    speak([`word-${word.code}`, "arabic-read-word"], () => {
      if (mine === spelling.current) setPhase("turn");
    });
  }, [word, speak]);

  useEffect(() => {
    if (ready) void spell();
  }, [ready, spell]);

  const send = async (audio: Blob) => {
    const session = getSession();
    if (session.status !== "signed-in") return;
    setPhase("checking");
    speak(["arabic-checking"]);
    const result = await readWord(session.token, childId, word.code, {
      audio,
      clientAttemptId: crypto.randomUUID(),
    });
    if (!alive.current) return;
    const reading: Reading = result.ok ? result.data : { kind: "failed" };
    const next = afterReading(tries.current, reading);
    tries.current = next.tries;
    const xp = reading.kind === "checked" ? reading.xp : 0;
    if (next.done) {
      setPhase("done");
      const said = new Promise<void>((resolve) => speak(next.lines, resolve));
      const shown = new Promise<void>((resolve) => setTimeout(resolve, PRAISE_MS));
      await Promise.all([said, shown]);
      if (alive.current) onDone(xp);
    } else {
      setPhase("turn");
      speak(next.lines);
    }
  };

  const recorder = useRecorder((audio) => void send(audio));

  async function record() {
    spelling.current += 1;
    setLit(-1);
    speak([]);
    const started = await recorder.start();
    if (started === "recording") setPhase("recording");
    else speak(["mic-off"]);
  }

  async function stop() {
    const audio = await recorder.stop();
    if (audio) void send(audio);
    else setPhase("turn");
  }

  const recording = phase === "recording";
  return (
    <div className="ap-lesson is-word">
      <h1 ref={headingRef} tabIndex={-1} className="ap-prompt">
        {heading}
      </h1>
      <p lang="ar" dir="rtl" className="ap-spelling" aria-hidden="true">
        {word.letters.map((letter, index) => (
          <span key={index} className={index === lit ? "ap-spelled is-lit" : "ap-spelled"}>
            {letter.letter}
          </span>
        ))}
      </p>
      <p lang="ar" dir="rtl" className="ap-read-word">
        {word.word}
      </p>
      <div className="ap-word-controls">
        <button
          type="button"
          className="ap-word-control"
          disabled={phase !== "turn"}
          onClick={() => void spell()}
        >
          <Volume2Icon className="ap-word-glyph" />
          {t.hearAgain}
        </button>
        <button
          type="button"
          className={recording ? "ap-word-control is-recording" : "ap-word-control"}
          disabled={phase !== "turn" && !recording}
          onClick={() => void (recording ? stop() : record())}
        >
          {recording ? (
            <StopIcon className="ap-word-glyph" />
          ) : (
            <MicIcon className="ap-word-glyph" />
          )}
          {recording ? t.stopRecording : recordLabel}
        </button>
      </div>
    </div>
  );
}
