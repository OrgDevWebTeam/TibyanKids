import { useEffect, useRef, useState } from "react";
import { PlayGlyph } from "@/features/child/components/lesson/story-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { apiUrl } from "@/shared/api/client";

type AudioButtonProps = {
  /** The sound, or sounds said one after the other (a letter's name, then its sound). */
  src: string | readonly string[];
  /** Plays by itself once this is true: after the pet has spoken. True by default. */
  start?: boolean;
  /** The pet is speaking: Play waits, so two voices never overlap. */
  locked?: boolean;
  /** Told when the sound starts and stops playing. */
  onPlaying?: (playing: boolean) => void;
  /** Told once the last sound has played to its end, or could not play at all. */
  onHeard?: () => void;
};

const address = (src: string) => (src.startsWith("/") ? apiUrl(src) : src);

/**
 * Learning/Audio button: says the step's sound when it opens (once `start` is true), then Pause,
 * Play and Play again. The browser may block a sound the child did not ask for: the button then
 * waits on Play.
 */
export function AudioButton({
  src,
  start = true,
  locked = false,
  onPlaying,
  onHeard,
}: AudioButtonProps) {
  const { dict } = useI18n();
  const t = dict.arabicPlanet;
  const sources = typeof src === "string" ? [src] : src;
  const player = useRef<HTMLAudioElement>(null);
  /** The sound playing, or to play next, from 0. */
  const [at, setAt] = useState(0);
  const [state, setState] = useState<"waiting" | "playing" | "ended">("waiting");
  /** Play when the next sound is loaded: true while the sounds follow each other. */
  const following = useRef(false);
  const told = useRef({ onPlaying, onHeard });
  told.current = { onPlaying, onHeard };

  useEffect(() => {
    told.current.onPlaying?.(state === "playing");
    if (state === "ended") told.current.onHeard?.();
  }, [state]);

  useEffect(() => {
    const element = player.current;
    if (start) element?.play().catch(() => undefined);
    return () => element?.pause();
  }, [start]);

  // The next sound of a row plays once its file is set.
  useEffect(() => {
    if (!following.current) return;
    following.current = false;
    player.current?.play().catch(() => setState("waiting"));
  }, [at]);

  const playing = state === "playing";
  return (
    <>
      {/* The words it says are on the screen. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <audio
        ref={player}
        src={address(sources[at] ?? "")}
        onPlay={() => setState("playing")}
        onPause={() => {
          if (!following.current) setState("waiting");
        }}
        onEnded={() => {
          if (at + 1 < sources.length) {
            following.current = true;
            setAt(at + 1);
          } else {
            setState("ended");
          }
        }}
        onError={() => {
          setState("waiting");
          // A sound that cannot play never keeps the step waiting.
          told.current.onHeard?.();
        }}
      />
      <button
        type="button"
        className="ap-audio"
        disabled={locked && !playing}
        aria-label={playing ? t.pause : state === "ended" ? t.repeat : t.play}
        onClick={() => {
          if (playing) {
            player.current?.pause();
          } else if (state === "ended" && at > 0) {
            // Play again: from the first sound of the row.
            following.current = true;
            setAt(0);
          } else {
            player.current?.play().catch(() => undefined);
          }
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
