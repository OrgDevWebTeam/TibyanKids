import { type Dictionary, useI18n } from "@/shared/i18n/locale-data";
import type { RefObject } from "react";
import { HouseGlyph } from "./story-icons";
import { PlaybackGlyph } from "./lesson-video";
import { MissionProgress } from "./manners-planet";

type FilmButtonProps = {
  resumes: RefObject<boolean>;
  filmPlaying: boolean;
  player: RefObject<HTMLVideoElement | null>;
  leave: RefObject<HTMLDialogElement | null>;
  opening: "welcome-back" | "greeting" | "steps";
  watching: boolean;
  states: ("done" | "not-started" | "current")[];
  labels: Dictionary["spaceHome"]["mannersWords"];
  film: { url: string | undefined; failed: boolean; fail: () => void; retry: () => void };
  toggleFilm: () => void;
};

/** Plays and stops the lesson's film. */
export function FilmButton({
  resumes,
  filmPlaying,
  player,
  leave,
  opening,
  watching,
  states,
  labels,
  film,
  toggleFilm,
}: FilmButtonProps) {
  const { dict } = useI18n();
  const m = dict.story.manners;
  return (
    <div className="mp-console">
      <button
        type="button"
        className="mp-home"
        onClick={() => {
          resumes.current = filmPlaying;
          player.current?.pause();
          leave.current?.showModal();
        }}
      >
        <HouseGlyph className="mp-home-glyph" />
        {m.home}
      </button>
      {/* "Welcome back" shows the progress on its card instead. */}
      {opening !== "welcome-back" && !watching && (
        <MissionProgress states={states} labels={labels} />
      )}
      {opening !== "welcome-back" && watching && (
        <button
          type="button"
          className="ap-audio sp-play"
          aria-label={
            !film.url && !film.failed
              ? dict.lessonVideo.loading
              : filmPlaying
                ? dict.arabicPlanet.pause
                : dict.arabicPlanet.play
          }
          disabled={!film.url}
          onClick={toggleFilm}
        >
          <PlaybackGlyph playback={filmPlaying ? "playing" : "waiting"} />
        </button>
      )}
    </div>
  );
}
