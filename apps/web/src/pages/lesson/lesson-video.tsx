import { AlertBanner, Button } from "@tibyan/ui";
import { type RefObject, useEffect, useState } from "react";
import { PlayGlyph } from "@/features/story/story-icons";
import { getStoryVideo } from "@/features/story/story-planet-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import "./story-planet.css";

// The video of a planet's window: a story's, or a Faith or Manners lesson's, which stops at its
// questions (planet-lesson.tsx).

export type Playback = "waiting" | "playing" | "ended";

/** Play, Pause and Repeat. Media glyphs are never mirrored in Arabic. */
export function PlaybackGlyph({ playback }: { playback: Playback }) {
  if (playback === "waiting") return <PlayGlyph className="ap-audio-glyph" />;
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="ap-audio-glyph">
      {playback === "playing" ? (
        <>
          <rect x="5" y="3" width="5" height="18" rx="1.5" />
          <rect x="14" y="3" width="5" height="18" rx="1.5" />
        </>
      ) : (
        <>
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
        </>
      )}
    </svg>
  );
}

/**
 * The video of a story or lesson, played from memory: the API gives it only with the token. With no
 * content id there is nothing to load.
 */
export function useContentVideo(childId: string, contentId: string | undefined) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!contentId) return;
    let here = true;
    let made: string | undefined;
    const load = async () => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      const result = await getStoryVideo(session.token, childId, contentId);
      if (!here) return;
      if (!result.ok) {
        setFailed(true);
        return;
      }
      made = URL.createObjectURL(result.data);
      setUrl(made);
    };
    void load();
    return () => {
      here = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [childId, contentId, attempt]);

  return {
    url,
    failed,
    fail: () => {
      setUrl(undefined);
      setFailed(true);
    },
    retry: () => {
      setFailed(false);
      setAttempt((count) => count + 1);
    },
  };
}

type LessonVideoProps = {
  playerRef: RefObject<HTMLVideoElement | null>;
  video: ReturnType<typeof useContentVideo>;
  /** Behind a question or the pet's hello: the video keeps its place. */
  hidden: boolean;
  /** The second to start from. */
  start: number;
  onTime: (seconds: number) => void;
  onPlaying: (playing: boolean) => void;
  onEnded: () => void;
  /** The finished lesson could not be saved. */
  saveFailed: boolean;
  onSaveAgain: () => void;
  /** Goes on without the video when it cannot be opened; none when the lesson is only a video. */
  onSkip?: () => void;
};

/** The lesson's video in the window, with its timeline and what to do when it cannot be opened. */
export function LessonVideo({
  playerRef,
  video,
  hidden,
  start,
  onTime,
  onPlaying,
  onEnded,
  saveFailed,
  onSaveAgain,
  onSkip,
}: LessonVideoProps) {
  const { dict } = useI18n();
  const t = dict.lessonVideo;
  const [played, setPlayed] = useState(0);
  return (
    <div className={hidden ? "sp-player is-waiting" : "sp-player"}>
      {/* The API has no captions for a lesson's video. */}
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        ref={playerRef}
        className="sp-video"
        src={video.url}
        playsInline
        preload="auto"
        onLoadedMetadata={(event) => {
          event.currentTarget.currentTime = start;
        }}
        onTimeUpdate={({ currentTarget: { currentTime, duration } }) => {
          setPlayed(duration > 0 ? currentTime / duration : 0);
          onTime(currentTime);
        }}
        onPlay={() => onPlaying(true)}
        onPause={() => onPlaying(false)}
        onEnded={() => {
          setPlayed(1);
          onEnded();
        }}
        onError={video.fail}
      />
      <div
        role="progressbar"
        aria-label={t.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(played * 100)}
        className="sp-timeline"
      >
        <span className="sp-timeline-fill" style={{ width: `${played * 100}%` }} />
      </div>
      {(video.failed || saveFailed) && (
        <div className="sp-failed">
          <AlertBanner tone="danger">{video.failed ? t.failed : dict.story.saveFailed}</AlertBanner>
          <div className="mp-actions">
            <Button variant="fun" onClick={video.failed ? video.retry : onSaveAgain}>
              {dict.arabicPlanet.again}
            </Button>
            {video.failed && onSkip && (
              <Button variant="ghost" onClick={onSkip}>
                {t.skip}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
