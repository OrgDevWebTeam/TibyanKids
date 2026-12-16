import { useEffect, useRef, useState } from "react";
import { PlayGlyph } from "@/features/story/story-icons";
import { useI18n } from "@/i18n/locale-data";
import { apiUrl } from "@/lib/api/client";

/**
 * Learning/Audio button: says the step's sound when it opens, then Pause, Play and Play again. The
 * browser may block a sound the child did not ask for: the button then waits on Play.
 */
export function AudioButton({ src }: { src: string }) {
  const { dict } = useI18n();
  const t = dict.arabicPlanet;
  const player = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"waiting" | "playing" | "ended">("waiting");

  useEffect(() => {
    const element = player.current;
    element?.play().catch(() => undefined);
    return () => element?.pause();
  }, []);

  const playing = state === "playing";
  return (
    <>
      {/* The words it says are on the screen. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={player}
        src={src.startsWith("/") ? apiUrl(src) : src}
        onPlay={() => setState("playing")}
        onPause={() => setState("waiting")}
        onEnded={() => setState("ended")}
        onError={() => setState("waiting")}
      />
      <button
        type="button"
        className="ap-audio"
        aria-label={playing ? t.pause : state === "ended" ? t.repeat : t.play}
        onClick={() => {
          if (playing) player.current?.pause();
          else player.current?.play().catch(() => undefined);
        }}
      >
        {playing ? (
          <svg viewBox="0 0 24 24" aria-hidden="true" className="ap-audio-glyph">
            <rect x="5" y="3" width="5" height="18" rx="1.5" />
            <rect x="14" y="3" width="5" height="18" rx="1.5" />
          </svg>
        ) : state === "ended" ? (
          <svg viewBox="0 0 24 24" aria-hidden="true" className="ap-audio-glyph">
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
        ) : (
          <PlayGlyph className="ap-audio-glyph" />
        )}
      </button>
    </>
  );
}
