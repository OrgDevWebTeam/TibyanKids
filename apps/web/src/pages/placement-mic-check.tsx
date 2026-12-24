import { Button, buttonClasses } from "@tibyan/ui";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { MicIcon } from "@/features/dashboard/dashboard-icons";
import {
  CHECK_SECONDS,
  FRAME_SECONDS,
  frameDbfs,
  heardSpeech,
  judgeLevels,
} from "@/features/placement/mic-level";
import { useI18n } from "@/i18n/locale-data";
import "./quran-planet.css";

/** After this many checks that did not hear the child, they may go on without the microphone. */
export const CHECKS_BEFORE_WITHOUT_MIC = 3;

type CheckState = "idle" | "listening" | "heard" | "silent" | "noisy" | "off";

// A passed check is kept for this part of the test, in this tab only: another day, or another
// device, is checked again.
const passedKey = (placementId: string) => `tibyan.placementMicCheck.${placementId}`;

export function micCheckPassed(placementId: string): boolean {
  try {
    return window.sessionStorage.getItem(passedKey(placementId)) === "passed";
  } catch {
    return false;
  }
}

function rememberPassed(placementId: string) {
  try {
    window.sessionStorage.setItem(passedKey(placementId), "passed");
  } catch {
    // Without storage the check comes again after a reload: no harm
  }
}

/**
 * Listens for up to CHECK_SECONDS and says what it heard (features/placement/mic-level.ts). It
 * keeps only the level of each frame: no audio is recorded or sent.
 */
function useMicCheck() {
  const [state, setState] = useState<CheckState>("idle");
  const [missed, setMissed] = useState(0);
  const stopRef = useRef<() => void>(() => undefined);

  useEffect(() => () => stopRef.current(), []);

  const listen = useCallback(async () => {
    stopRef.current();
    const AudioContextType = window.AudioContext;
    if (!navigator.mediaDevices?.getUserMedia || !AudioContextType) {
      setState("off");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState("off");
      return;
    }
    setState("listening");
    const context = new AudioContextType();
    void context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 2048;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const levels: number[] = [];

    // The first frame comes after `stop` and `finish` below are set up.
    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      levels.push(frameDbfs(samples));
      // Done as soon as speech is heard; otherwise at the end, which says why not
      if (heardSpeech(levels)) finish("heard");
      else if (levels.length * FRAME_SECONDS >= CHECK_SECONDS) finish(judgeLevels(levels));
    }, FRAME_SECONDS * 1000);
    const stop = () => {
      window.clearInterval(timer);
      stream.getTracks().forEach((track) => track.stop());
      void context.close().catch(() => undefined);
      stopRef.current = () => undefined;
    };
    stopRef.current = stop;
    const finish = (verdict: CheckState) => {
      stop();
      setState(verdict);
      if (verdict !== "heard") setMissed((count) => count + 1);
    };
  }, []);

  return { state, missed, listen };
}

type MicCheckProps = {
  /** The part of the test being taken: a passed check is kept for it. */
  placementId: string;
  /** The child was heard: the reading can start. */
  onPassed: () => void;
  /** The child goes on without the microphone. */
  onWithoutMic: () => void;
  /** Going on without the microphone is being sent. */
  sending: boolean;
  /** Going on without the microphone did not reach the API. */
  failed: boolean;
};

/**
 * The microphone check before the first reading of a part of the placement test: a card over the
 * quest, as the AI notice is. It must hear real sound, not only get the browser's permission, and
 * tells "no sound" apart from "too much noise". After three checks that heard nothing, or with the
 * microphone off, the child can go on without it.
 */
export function MicCheck({ placementId, onPassed, onWithoutMic, sending, failed }: MicCheckProps) {
  const { dict } = useI18n();
  const t = dict.placement.micCheck;
  const titleId = useId();
  const { state, missed, listen } = useMicCheck();
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => first.current?.focus(), [state]);

  function passed() {
    rememberPassed(placementId);
    onPassed();
  }

  const status = {
    idle: t.body,
    listening: t.listening,
    heard: t.heard,
    silent: t.silent,
    noisy: t.noisy,
    off: dict.placement.micOff,
  }[state];
  const action =
    state === "heard"
      ? t.goOn
      : state === "listening"
        ? t.listening
        : state === "idle"
          ? t.start
          : t.tryAgain;
  const offerWithoutMic = state === "off" || missed >= CHECKS_BEFORE_WITHOUT_MIC;

  return (
    // One column no wider than the screen: on an upright phone the card would run off its side
    <div className="qp-note grid-cols-[minmax(0,1fr)]">
      <div role="dialog" aria-labelledby={titleId} className="qp-note-card">
        <h2
          id={titleId}
          className="flex items-center justify-center gap-2 text-xl leading-7 font-bold"
        >
          <MicIcon className="size-6" />
          {t.title}
        </h2>
        {/* Not the AI notice's small text: this one is for the child. The card scales it (zoom). */}
        <p role="status" className="text-center text-xl leading-8 font-medium text-ink">
          {status}
        </p>
        <button
          ref={first}
          type="button"
          disabled={state === "listening" || sending}
          aria-busy={state === "listening" || undefined}
          onClick={() => void (state === "heard" ? passed() : listen())}
          className={buttonClasses("primary", "md", true)}
        >
          {action}
        </button>
        {offerWithoutMic && state !== "listening" && (
          <Button fullWidth variant="secondary" loading={sending} onClick={onWithoutMic}>
            {dict.placement.withoutMic}
          </Button>
        )}
        {failed && (
          <p role="alert" className="text-center text-xl leading-8 text-danger">
            {dict.placement.sendFailed}
          </p>
        )}
      </div>
    </div>
  );
}
