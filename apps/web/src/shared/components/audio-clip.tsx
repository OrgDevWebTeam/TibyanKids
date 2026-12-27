import { useEffect, useRef, useState } from "react";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { clock, readWaveform } from "@/shared/utils/waveform";
import { PauseIcon, PlayIcon } from "./dashboard-icons";
import { FOCUS_RING } from "./frame-look";

// A short recording in a card: a child's recitation, or what a teacher said about it. It is loaded
// the first time it is played (listening to a child is written down, so never before), then shows
// its waveform and its length, and the listener can move in it.

const BARS = 36;
/** Drawn until the recording is loaded. */
const PLACEHOLDER = Array.from({ length: BARS }, (_, bar) => 0.3 + 0.25 * Math.sin(bar * 1.7) ** 2);

/** The clip that plays now: starting another one stops it. */
let playingNow: HTMLAudioElement | null = null;

type State = "idle" | "loading" | "ready" | "failed";

/** A button that plays a sound. */
export function AudioClip({
  load,
  playLabel,
  pauseLabel,
}: {
  load: () => Promise<ApiResult<Blob>>;
  playLabel: string;
  pauseLabel: string;
}) {
  const { dict } = useI18n();
  const t = dict.audioClip;
  const audio = useRef<HTMLAudioElement | null>(null);
  const gone = useRef(false);
  const [state, setState] = useState<State>("idle");
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(Number.NaN);
  const [peaks, setPeaks] = useState<number[]>(PLACEHOLDER);

  // Leaving the page stops the sound and frees it.
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      const player = audio.current;
      if (!player) return;
      player.pause();
      URL.revokeObjectURL(player.src);
      if (playingNow === player) playingNow = null;
      audio.current = null;
    };
  }, []);

  function play(player: HTMLAudioElement) {
    if (playingNow !== player) playingNow?.pause();
    playingNow = player;
    player.play().catch((error: unknown) => {
      // The browser wants a new tap after the wait, or another clip was started: still ready
      const name = error instanceof DOMException ? error.name : "";
      if (name !== "NotAllowedError" && name !== "AbortError") setState("failed");
    });
  }

  async function toggle() {
    const player = audio.current;
    if (player && state === "ready") {
      if (player.paused) play(player);
      else player.pause();
      return;
    }
    if (state === "loading") return;
    setState("loading");
    const result = await load().catch(() => null);
    if (gone.current) return;
    if (!result?.ok) return setState("failed");
    const wave = await readWaveform(result.data, BARS);
    // It may have been left while it was read
    if (gone.current) return;
    if (audio.current) URL.revokeObjectURL(audio.current.src);
    const next = new Audio(URL.createObjectURL(result.data));
    next.onplay = () => setPlaying(true);
    next.onpause = () => setPlaying(false);
    next.ontimeupdate = () => setAt(next.currentTime);
    next.onended = () => {
      next.currentTime = 0;
      setAt(0);
    };
    next.onerror = () => {
      if (!gone.current) setState("failed");
    };
    next.onloadedmetadata = () => {
      if (Number.isFinite(next.duration)) setLength(next.duration);
    };
    if (wave) {
      setPeaks(wave.peaks);
      setLength(wave.seconds);
    }
    audio.current = next;
    setAt(0);
    setState("ready");
    play(next);
  }

  const known = Number.isFinite(length) && length > 0;
  const played = known ? at / length : 0;

  return (
    <div className="flex flex-col gap-2">
      <div
        aria-busy={state === "loading"}
        className="flex items-center gap-3 rounded-full border border-line bg-surface p-1.5 pe-4"
      >
        <button
          type="button"
          aria-label={playing ? pauseLabel : playLabel}
          onClick={() => void toggle()}
          className={`grid size-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary ${FOCUS_RING}`}
        >
          {state === "loading" ? (
            <span
              aria-hidden="true"
              className="size-5 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
            />
          ) : playing ? (
            <PauseIcon className="size-5" />
          ) : (
            <PlayIcon className="size-5 fill-current" />
          )}
        </button>
        {/* A recording moves from left to right in every language, like its time. */}
        <div dir="ltr" className="relative h-8 min-w-0 flex-1">
          <div aria-hidden="true" className="flex h-full items-center justify-between gap-px">
            {peaks.map((peak, index) => (
              <span
                // The bars never move or reorder.
                key={index}
                style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
                className={`w-0.5 shrink-0 rounded-full sm:w-[3px] ${
                  state === "ready" && index / BARS < played ? "bg-primary" : "bg-primary/30"
                }`}
              />
            ))}
          </div>
          {state === "ready" && known && (
            <input
              type="range"
              min={0}
              max={length}
              step={0.1}
              value={Math.min(at, length)}
              aria-label={t.position}
              aria-valuetext={`${clock(at)} / ${clock(length)}`}
              onChange={(event) => {
                const player = audio.current;
                if (!player) return;
                player.currentTime = Number(event.target.value);
                setAt(player.currentTime);
              }}
              className={`absolute inset-0 size-full cursor-pointer opacity-0 focus-visible:opacity-30 ${FOCUS_RING}`}
            />
          )}
        </div>
        {state === "ready" && (
          <span dir="ltr" className="shrink-0 text-caption font-bold text-ink-muted tabular-nums">
            {clock(playing || at > 0 ? at : length)}
          </span>
        )}
      </div>
      {state === "failed" && (
        <p role="alert" className="text-sm leading-5 font-medium text-danger">
          {t.failed}
        </p>
      )}
    </div>
  );
}
