import { type RefObject, useEffect, useRef, useState } from "react";
import { useI18n } from "@/shared/i18n/locale-data";

// Cinema mode and fullscreen for a planet's video (Mousa, 2026-12-27; Ola drew neither). Cinema
// takes the cockpit's frame, sky, clock and side windows away, so the video fills the screen with
// Play and Home still under it. Fullscreen is cinema with the browser and the console out of the
// way too: Play floats over the video while the child touches it. The timeline shows only for a
// few seconds after a touch or a hover, and while the video is not playing (Mousa, 2026-12-27).

/** How long the timeline, and Play in fullscreen, stay after the last touch or hover. */
export const SHOWN_MS = 3000;

export type VideoView = ReturnType<typeof useVideoView>;

/**
 * The cockpit's view; `cockpit` is the planet's <main>, the part that goes fullscreen, and
 * `playing` whether its video plays now.
 */
export function useVideoView(cockpit: RefObject<HTMLElement | null>, playing: boolean) {
  const [cinema, setCinema] = useState(false);
  const [full, setFull] = useState(false);
  const [touched, setTouched] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const poke = () => {
    setTouched(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setTouched(false), SHOWN_MS);
  };
  // iPhone Safari cannot put a page part in fullscreen, only a bare video, which would hide the
  // lesson's questions. There the button is left out and cinema still fills the screen.
  const [canFull] = useState(
    () => typeof document !== "undefined" && document.fullscreenEnabled === true,
  );

  useEffect(() => {
    const onChange = () => setFull(document.fullscreenElement === cockpit.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      // Leaving the planet leaves fullscreen too
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [cockpit]);

  const toggleFull = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    const element = cockpit.current;
    if (!element?.requestFullscreen) return;
    element
      .requestFullscreen()
      .then(() => {
        // A phone turns sideways for the video where the browser allows it
        const orientation = screen.orientation as ScreenOrientation & {
          lock?: (to: string) => Promise<void>;
        };
        return orientation.lock?.("landscape");
      })
      .catch(() => undefined);
  };

  return {
    cinema,
    full,
    canFull,
    /** For the cockpit's class: fullscreen looks like cinema, with no console. */
    className:
      (cinema || full ? " is-cinema" : "") +
      (full ? " is-full" : "") +
      (touched || !playing ? " is-active" : ""),
    /** For the cockpit: a touch, a hover or a key shows the timeline again. */
    pointer: { onPointerMove: poke, onPointerDown: poke, onKeyDown: poke },
    toggleCinema: () => setCinema((on) => !on),
    toggleFull,
  };
}

/** The two buttons over the video, beside its ⋯. */
export function VideoViewButtons({ view }: { view: VideoView }) {
  const t = useI18n().dict.storyPlanet;
  return (
    <div className="sp-view">
      <button
        type="button"
        className="sp-round"
        aria-label={t.cinema}
        aria-pressed={view.cinema || view.full}
        disabled={view.full}
        onClick={view.toggleCinema}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="sp-view-glyph">
          <rect x="2" y="6" width="20" height="12" rx="2" />
          <path d="M6 21h12" />
        </svg>
      </button>
      {view.canFull && (
        <button
          type="button"
          className="sp-round"
          aria-label={t.fullscreen}
          aria-pressed={view.full}
          onClick={view.toggleFull}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true" className="sp-view-glyph">
            {view.full ? (
              <path d="M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6" />
            ) : (
              <path d="M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6" />
            )}
          </svg>
        </button>
      )}
    </div>
  );
}
