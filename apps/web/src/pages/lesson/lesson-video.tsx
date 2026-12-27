import { AlertBanner, Button, CircleAlertIcon } from "@tibyan/ui";
import { type RefObject, useEffect, useRef, useState } from "react";
import { PlayGlyph } from "@/features/story/story-icons";
import { getStoryVideo } from "@/features/story/story-planet-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { ReportContent } from "./report-content";
import { type VideoView, VideoViewButtons } from "./video-view";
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
  /** The lesson, for "Report content" under the ⋯ (Mohammad, 2026-12-26, as on a story). */
  contentId?: string;
  /** Cinema mode and fullscreen (video-view.tsx). */
  view?: VideoView;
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
  contentId,
  view,
}: LessonVideoProps) {
  const { dict } = useI18n();
  const t = dict.lessonVideo;
  const [played, setPlayed] = useState(0);
  return (
    <>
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
            <AlertBanner tone="danger">
              {video.failed ? t.failed : dict.story.saveFailed}
            </AlertBanner>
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
      {view && !hidden && video.url && <VideoViewButtons view={view} />}
      {contentId && !hidden && video.url && (
        <ReportMenu playerRef={playerRef} contentId={contentId} />
      )}
    </>
  );
}

/**
 * The ⋯ over the video and its one item, "Report content": the video pauses while they are open
 * and goes on after, as on a story (story-planet.tsx).
 */
function ReportMenu({
  playerRef,
  contentId,
}: {
  playerRef: RefObject<HTMLVideoElement | null>;
  contentId: string;
}) {
  const t = useI18n().dict.storyPlanet;
  const [open, setOpen] = useState(false);
  /** The second the video paused at, while the report is open. */
  const [reportAt, setReportAt] = useState<number>();
  const menu = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  /** The video was playing when the menu opened, so it goes on after. */
  const resumes = useRef(false);

  const pause = () => {
    const player = playerRef.current;
    resumes.current = Boolean(player && !player.paused && !player.ended);
    player?.pause();
  };
  const goOn = () => {
    if (resumes.current) playerRef.current?.play().catch(() => undefined);
    resumes.current = false;
  };
  const goOnRef = useRef(goOn);
  goOnRef.current = goOn;

  // A tap outside the menu, or Escape, closes it and the video goes on.
  useEffect(() => {
    if (!open) return;
    const close = () => {
      setOpen(false);
      goOnRef.current();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !more.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      close();
      more.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <>
      <button
        ref={more}
        type="button"
        className="sp-more sp-round"
        aria-label={t.more}
        aria-expanded={open}
        onClick={() => {
          if (open) goOn();
          else pause();
          setOpen(!open);
        }}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="sp-more-glyph">
          <circle cx="5" cy="12" r="2" />
          <circle cx="12" cy="12" r="2" />
          <circle cx="19" cy="12" r="2" />
        </svg>
      </button>
      {open && (
        <div ref={menu} className="sp-menu">
          <button
            type="button"
            className="sp-menu-item"
            onClick={() => {
              setOpen(false);
              setReportAt(playerRef.current?.currentTime ?? 0);
            }}
          >
            <span className="sp-menu-badge">
              <CircleAlertIcon className="size-5" />
            </span>
            {t.report.title}
          </button>
        </div>
      )}
      {reportAt !== undefined && (
        <ReportContent
          lesson
          storyId={contentId}
          pausedAt={reportAt}
          onClose={() => {
            setReportAt(undefined);
            more.current?.focus();
            goOn();
          }}
        />
      )}
    </>
  );
}
