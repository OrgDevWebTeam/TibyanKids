import type { Dispatch, SetStateAction, RefObject } from "react";
import { HouseGlyph } from "./story-icons";
import { useI18n } from "@/shared/i18n/locale-data";
import { type Playback, PlaybackGlyph } from "./lesson-video";

type StoryControlsProps = {
  pause: () => void;
  setLeaving: Dispatch<SetStateAction<boolean>>;
  leave: RefObject<HTMLDialogElement | null>;
  goOn: () => void;
  playLabel: string;
  video: { url: string | undefined; failed: boolean; fail: () => void; retry: () => void };
  togglePlay: () => void;
  playback: Playback;
};

/** Plays the film, and goes on when it is over. */
export function StoryControls({
  pause,
  setLeaving,
  leave,
  goOn,
  playLabel,
  video,
  togglePlay,
  playback,
}: StoryControlsProps) {
  const { dict } = useI18n();
  const m = dict.story.manners;
  return (
    <div className="mp-console">
      <button
        type="button"
        className="mp-home"
        onClick={() => {
          pause();
          setLeaving(true);
          leave.current?.addEventListener(
            "close",
            () => {
              setLeaving(false);
              goOn();
            },
            { once: true },
          );
          leave.current?.showModal();
        }}
      >
        <HouseGlyph className="mp-home-glyph" />
        {m.home}
      </button>
      <button
        type="button"
        className="ap-audio sp-play"
        aria-label={playLabel}
        disabled={!video.url}
        onClick={togglePlay}
      >
        <PlaybackGlyph playback={playback} />
      </button>
    </div>
  );
}
