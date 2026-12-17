import { Button } from "@tibyan/ui";
import { useEffect, useRef, useState } from "react";
import { CircleXIcon, PauseIcon, PlayIcon } from "@/features/dashboard/dashboard-icons";
import { FOCUS_RING } from "@/features/dashboard/parent-frame";
import { fill } from "@/features/sessions/session-format";
import { recordingUrl } from "@/features/teacher/teacher-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";

// The child's recording in the recitation review (Figma "Teacher dashboard", 11 · Recitation
// review: Default, Audio loading, Audio unsupported). Only recordings a teacher reviews are kept,
// for 30 days (Mohammad and Qussai, 2026-12-17). The AI gives no times in the child's recording,
// so the flags are not marked on the waveform (Mousa, 2026-12-17).

/** How many bars the waveform has. */
const BARS = 64;
/** The speeds Speed goes through, one per press. */
const SPEEDS = [1, 0.75, 0.5] as const;

type State =
  | { kind: "loading" }
  /** The platform keeps the recording away from teachers, or it was deleted. */
  | { kind: "closed" }
  | { kind: "unsupported"; type: string }
  | { kind: "ready"; src: string; peaks: number[]; type: string };

/** "0:42" */
export function clock(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return "--:--";
  const whole = Math.floor(seconds);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}

/** ".3gp" for audio/3gpp: the file type named in "We can't play this recording". */
export function fileType(contentType: string) {
  const sub = contentType.split(";")[0]?.split("/")[1] ?? "";
  const known: Record<string, string> = { "3gpp": "3gp", mpeg: "mp3", mp4: "m4a", "x-m4a": "m4a" };
  return `.${known[sub] ?? (sub || "?")}`;
}

/** The loudest sample of each of `bars` equal parts, from 0 to 1. Pure, so it is easy to test. */
export function peaksOf(samples: Float32Array, bars = BARS): number[] {
  const size = Math.max(1, Math.floor(samples.length / bars));
  const peaks = Array.from({ length: bars }, (_, bar) => {
    let peak = 0;
    for (let i = bar * size; i < Math.min(samples.length, (bar + 1) * size); i += 1) {
      peak = Math.max(peak, Math.abs(samples[i] ?? 0));
    }
    return peak;
  });
  const top = Math.max(...peaks, 0.0001);
  return peaks.map((peak) => peak / top);
}

/** Reads the recording, and its waveform when the browser can decode it. */
async function load(noteId: string, signal: AbortSignal): Promise<State> {
  const session = getSession();
  if (session.status !== "signed-in") return { kind: "closed" };
  const url = await recordingUrl(session.token, noteId);
  if (!url.ok) return { kind: "closed" };
  const res = await fetch(url.data, { signal });
  if (!res.ok) return { kind: "closed" };
  const blob = await res.blob();
  const type = blob.type || res.headers.get("content-type") || "";
  if (document.createElement("audio").canPlayType(type) === "") {
    return { kind: "unsupported", type };
  }
  let peaks: number[] = [];
  try {
    const context = new OfflineAudioContext(1, 1, 44100);
    const decoded = await context.decodeAudioData(await blob.arrayBuffer());
    peaks = peaksOf(decoded.getChannelData(0));
  } catch {
    // The audio element may still play what Web Audio cannot decode: a flat waveform then
  }
  return { kind: "ready", src: URL.createObjectURL(blob), peaks, type };
}

const BOX = "flex flex-col gap-4 rounded-card bg-surface-muted p-4 lg:p-5";

export function RecordingPlayer({
  noteId,
  childName,
  onAskAgain,
}: {
  noteId: string;
  childName: string;
  /** "Request a new recording": opens Cannot assess, which asks the family for a new one. */
  onAskAgain?: () => void;
}) {
  const { dict } = useI18n();
  const t = dict.teacher.recitation.player;
  const [state, setState] = useState<State>({ kind: "loading" });
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [length, setLength] = useState(Number.NaN);
  const [speed, setSpeed] = useState<(typeof SPEEDS)[number]>(1);

  useEffect(() => {
    const stop = new AbortController();
    let src: string | undefined;
    setState({ kind: "loading" });
    load(noteId, stop.signal)
      .then((next) => {
        if (next.kind === "ready") src = next.src;
        if (!stop.signal.aborted) setState(next);
      })
      .catch(() => {
        if (!stop.signal.aborted) setState({ kind: "closed" });
      });
    return () => {
      stop.abort();
      if (src) URL.revokeObjectURL(src);
    };
  }, [noteId]);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = speed;
  }, [speed]);

  if (state.kind === "closed") {
    return (
      <p className="rounded-card bg-surface-muted p-4 text-sm leading-[22px] font-medium text-ink-muted">
        {dict.teacher.recitation.recordingClosed}
      </p>
    );
  }

  const ready = state.kind === "ready";
  const played = Number.isFinite(length) && length > 0 ? at / length : 0;
  const peaks = ready && state.peaks.length > 0 ? state.peaks : Array<number>(BARS).fill(0.25);

  return (
    <div className={BOX}>
      {ready && (
        // A recited ayah: its text is the transcript, shown above in the Listen card
        // eslint-disable-next-line jsx-a11y/media-has-caption
        <audio
          ref={audio}
          src={state.src}
          preload="auto"
          onLoadedMetadata={(event) => setLength(event.currentTarget.duration)}
          onDurationChange={(event) => setLength(event.currentTarget.duration)}
          onTimeUpdate={(event) => setAt(event.currentTarget.currentTime)}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setState({ kind: "unsupported", type: state.type })}
        />
      )}
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={!ready}
          aria-label={playing ? t.pause : t.play}
          onClick={() => {
            const el = audio.current;
            if (!el) return;
            if (el.paused) void el.play();
            else el.pause();
          }}
          className={`grid size-12 shrink-0 place-items-center rounded-full bg-primary text-on-primary disabled:bg-transparent disabled:text-ink-disabled ${FOCUS_RING}`}
        >
          {playing ? (
            <PauseIcon className="size-6" />
          ) : (
            <PlayIcon className="size-6 rtl:-scale-x-100" />
          )}
        </button>
        <p
          className="min-w-0 flex-1 text-sm leading-5 font-bold text-ink tabular-nums"
          aria-live="polite"
        >
          {state.kind === "loading"
            ? t.loading
            : state.kind === "unsupported"
              ? `${clock(Number.NaN)} / ${clock(Number.NaN)}`
              : `${clock(at)} / ${clock(length)}`}
        </p>
        <button
          type="button"
          disabled={!ready}
          aria-label={fill(t.speedLabel, { speed: `${speed}×` })}
          onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length] ?? 1)}
          className={`min-h-12 shrink-0 rounded-full border border-ink bg-surface px-4 text-sm leading-5 font-bold text-ink disabled:border-transparent disabled:bg-transparent disabled:text-ink-disabled ${FOCUS_RING}`}
        >
          {fill(t.speed, { speed: `${speed}×` })}
        </button>
      </div>

      {state.kind === "unsupported" ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-card border border-danger bg-surface p-4"
        >
          <CircleXIcon className="mt-0.5 size-5 shrink-0 text-danger" />
          <div className="flex min-w-0 flex-col gap-3">
            <p className="leading-6 font-bold text-ink">{t.unsupportedTitle}</p>
            <p className="text-sm leading-5 font-medium text-ink-muted">
              {fill(state.type ? t.unsupportedBody : t.unsupportedBodyPlain, {
                type: fileType(state.type),
                child: childName,
              })}
            </p>
            {onAskAgain && (
              <Button variant="secondary" onClick={onAskAgain} className="self-start">
                {t.askAgain}
              </Button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="relative">
            {/* The waveform only shows the sound: the slider over it is what moves in it. */}
            <div
              aria-hidden="true"
              className="flex h-16 items-center justify-between gap-0.5 lg:h-20"
            >
              {peaks.map((peak, index) => (
                <span
                  // The bars never move or reorder.
                  key={index}
                  style={{ height: `${Math.max(10, Math.round(peak * 100))}%` }}
                  className={`w-0.5 shrink-0 rounded-full sm:w-1 ${
                    ready && index / peaks.length < played ? "bg-primary" : "bg-control/50"
                  }`}
                />
              ))}
            </div>
            {ready && (
              <input
                type="range"
                min={0}
                max={Number.isFinite(length) ? length : 0}
                step={0.1}
                value={at}
                aria-label={t.position}
                aria-valuetext={`${clock(at)} / ${clock(length)}`}
                onChange={(event) => {
                  const el = audio.current;
                  if (!el) return;
                  el.currentTime = Number(event.target.value);
                  setAt(el.currentTime);
                }}
                className={`absolute inset-0 size-full cursor-pointer opacity-0 ${FOCUS_RING}`}
              />
            )}
          </div>
          {state.kind === "loading" && (
            <p className="text-sm leading-5 font-medium text-ink-muted">{t.loadingRecording}</p>
          )}
          <div className="flex justify-between text-xs leading-4 font-medium text-ink-muted tabular-nums">
            <span>{clock(0)}</span>
            <span>{ready ? clock(length) : clock(Number.NaN)}</span>
          </div>
        </>
      )}
    </div>
  );
}
