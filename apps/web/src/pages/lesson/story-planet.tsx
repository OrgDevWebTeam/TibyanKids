import { AlertBanner, Button, CircleAlertIcon } from "@tibyan/ui";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import greenUrl from "@/assets/dashboard/planet-green.webp";
import { PET_SHIP_ART, type Pet } from "@/features/pet/pet-choice";
import { localDay, takeDailyGreeting } from "@/features/story/manners-planet-state";
import { SpaceBackground } from "@/features/story/space-background";
import { completeStory } from "@/features/story/story-api";
import { HouseGlyph, PlayGlyph } from "@/features/story/story-icons";
import { keepStoryPlace, storyPlace } from "@/features/story/story-place";
import { type VideoStory, getStoryVideo } from "@/features/story/story-planet-api";
import { useI18n } from "@/i18n/locale-data";
import { getSession } from "@/lib/session/session-store";
import { ChildLessonBubble, ChildLessonStatus } from "@/pages/child-lesson-bubble";
import { useChildLesson } from "@/pages/use-child-lesson";
import { Celebration, LeaveDialog } from "./manners-planet";
import { ReportContent } from "./report-content";
import "@/pages/arabic-planet.css";
import "./story-planet.css";

/** The pet says hi for 3s, docks in the console (700ms), and the story shows 0.8s after that. */
const DOCK_MS = 3000;
const OPEN_MS = 3800;
/** How long the ended video offers Repeat before the celebration: the design gives no time. */
const ENDED_MS = 3000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Playback = "waiting" | "playing" | "ended";

type StoryPlanetProps = {
  childId: string;
  childName: string;
  girl: boolean;
  pet: Pet;
  story: VideoStory;
};

/**
 * The Story planet's cockpit: the pet's hello, the video with one button (Play, Pause, then
 * Repeat), "Report content" under its ⋯, and the celebration once the video was watched.
 */
export function StoryPlanet({ childId, childName, girl, pet, story }: StoryPlanetProps) {
  const { dict } = useI18n();
  const t = dict.storyPlanet;
  const m = dict.story.manners;
  const audio = dict.arabicPlanet;

  const [greeting, setGreeting] = useState(() =>
    takeDailyGreeting(`${childId}:story`, localDay(new Date())),
  );
  const [docked, setDocked] = useState(!greeting);
  const [playback, setPlayback] = useState<Playback>("waiting");
  const [played, setPlayed] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  /** The second the video paused at, while the report is open. */
  const [reportAt, setReportAt] = useState<number>();
  const [saveFailed, setSaveFailed] = useState(false);
  const [finished, setFinished] = useState<{ xp: number }>();

  const player = useRef<HTMLVideoElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const leave = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The video was playing when something opened over it, so it goes on after. */
  const resumes = useRef(false);
  /** The finished story's XP: it is recorded once, however often the video is watched. */
  const recorded = useRef<number>(undefined);
  const greetingId = useId();
  const reminder = useChildLesson();
  const video = useStoryVideo(childId, story.id);

  useEffect(() => {
    if (!greeting) return;
    const dock = setTimeout(() => setDocked(true), DOCK_MS);
    const open = setTimeout(() => setGreeting(false), OPEN_MS);
    return () => {
      clearTimeout(dock);
      clearTimeout(open);
    };
  }, [greeting]);

  const covered = menuOpen || leaving || reportAt !== undefined;

  // The video ended: the story is recorded, and the celebration comes unless the child repeats it.
  useEffect(() => {
    if (playback !== "ended" || covered || saveFailed) return;
    let here = true;
    /** Nothing when it could not be saved. */
    const record = async () => {
      if (recorded.current !== undefined) return recorded.current;
      const session = getSession();
      if (session.status !== "signed-in") return undefined;
      const result = await completeStory(session.token, childId, story.id);
      if (!result.ok) return undefined;
      // Saved again, it gives 0: the first answer is the one to celebrate.
      recorded.current ??= result.data.xp;
      return recorded.current;
    };
    const finish = async () => {
      const [xp] = await Promise.all([record(), wait(ENDED_MS)]);
      if (!here) return;
      if (xp === undefined) setSaveFailed(true);
      else setFinished({ xp });
    };
    void finish();
    return () => {
      here = false;
    };
  }, [playback, covered, saveFailed, childId, story.id]);

  useEffect(() => {
    if (finished) heading.current?.focus();
  }, [finished]);

  const pause = () => {
    resumes.current = playback === "playing";
    player.current?.pause();
  };
  const goOn = useCallback(() => {
    if (resumes.current) player.current?.play().catch(() => undefined);
    resumes.current = false;
  }, []);

  // A tap outside the menu, or Escape, closes it and the video goes on.
  useEffect(() => {
    if (!menuOpen) return;
    const close = () => {
      setMenuOpen(false);
      goOn();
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
  }, [menuOpen, goOn]);

  if (finished) {
    return (
      <Celebration
        childId={childId}
        pet={pet}
        headingRef={heading}
        planet="story"
        xp={finished.xp}
      />
    );
  }

  const playing = playback === "playing";
  const togglePlay = () => {
    // Play during the hello starts the story at once.
    setDocked(true);
    setGreeting(false);
    setSaveFailed(false);
    if (playing) player.current?.pause();
    else player.current?.play().catch(() => undefined);
  };
  let playLabel = audio.play;
  if (!video.url && !video.failed) playLabel = t.loading;
  else if (playing) playLabel = audio.pause;
  else if (playback === "ended") playLabel = audio.repeat;

  return (
    <main className="mp-cockpit ap-cockpit is-story">
      <span aria-hidden="true" className="mp-side mp-side-start" />
      <span aria-hidden="true" className="mp-side mp-side-end" />

      <div className="mp-window">
        <SpaceBackground />
        <span aria-hidden="true" className="mp-streak mp-streak-1" />
        <span aria-hidden="true" className="mp-streak mp-streak-2" />
        <span aria-hidden="true" className="mp-streak mp-streak-3" />
        {!greeting && <h1 className="sr-only">{story.title}</h1>}
        {/* There under the hello too, so Play works from the start. */}
        <div className={greeting ? "sp-player is-waiting" : "sp-player"}>
          {/* The API has no captions for a story's video. */}
          {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
          <video
            ref={player}
            className="sp-video"
            src={video.url}
            playsInline
            preload="auto"
            onLoadedMetadata={(event) => {
              event.currentTarget.currentTime = storyPlace(childId, story.id);
            }}
            onTimeUpdate={({ currentTarget: { currentTime, duration } }) => {
              setPlayed(duration > 0 ? currentTime / duration : 0);
              // Leaving the planet and coming back goes on from here.
              keepStoryPlace(childId, story.id, currentTime);
            }}
            onPlay={() => setPlayback("playing")}
            onPause={(event) => {
              if (!event.currentTarget.ended) setPlayback("waiting");
            }}
            onEnded={() => {
              keepStoryPlace(childId, story.id, 0);
              setPlayed(1);
              setPlayback("ended");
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
                {video.failed ? t.videoFailed : dict.story.saveFailed}
              </AlertBanner>
              <Button
                variant="fun"
                onClick={video.failed ? video.retry : () => setSaveFailed(false)}
              >
                {audio.again}
              </Button>
            </div>
          )}

          <button
            ref={more}
            type="button"
            className="sp-more"
            aria-label={t.more}
            aria-expanded={menuOpen}
            onClick={() => {
              if (menuOpen) goOn();
              else pause();
              setMenuOpen(!menuOpen);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" className="sp-more-glyph">
              <circle cx="5" cy="12" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="19" cy="12" r="2" />
            </svg>
          </button>
          {menuOpen && (
            <div ref={menu} className="sp-menu">
              <button
                type="button"
                className="sp-menu-item"
                onClick={() => {
                  setMenuOpen(false);
                  setReportAt(player.current?.currentTime ?? 0);
                }}
              >
                <span className="sp-menu-badge">
                  <CircleAlertIcon className="size-5" />
                </span>
                {t.report.title}
              </button>
            </div>
          )}
        </div>
      </div>

      <p className="mp-plate">
        <img src={greenUrl} alt="" width={36} height={36} />
        <bdi>{t.plate.replace("{title}", story.title)}</bdi>
      </p>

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

      <img
        className={docked ? "mp-pet" : "mp-pet is-centre"}
        src={docked ? PET_SHIP_ART[pet].quiet : PET_SHIP_ART[pet].waving}
        alt=""
        width={256}
        height={256}
      />
      {greeting && (
        <section
          aria-labelledby={greetingId}
          className={docked ? "mp-bubble mp-greeting is-gone" : "mp-bubble mp-greeting"}
        >
          <h1 id={greetingId} className="mp-bubble-title">
            {m.hi.replace("{name}", childName)}
          </h1>
          <p className="mp-bubble-text">{t.letsWatch}</p>
          <span aria-hidden="true" className="mp-bubble-tail" />
        </section>
      )}
      {docked && !greeting && reminder?.speaking && (
        <ChildLessonBubble reminder={reminder} className="cw-lesson-cockpit" />
      )}
      <ChildLessonStatus reminder={reminder} />

      {reportAt !== undefined && (
        <ReportContent
          storyId={story.id}
          pausedAt={reportAt}
          onClose={() => {
            setReportAt(undefined);
            more.current?.focus();
            goOn();
          }}
        />
      )}
      <LeaveDialog
        dialogRef={leave}
        pet={pet}
        childName={childName}
        title={girl ? t.leaveTitleGirl : t.leaveTitle}
        words={girl ? audio.girl : undefined}
      />
    </main>
  );
}

/** Play, Pause and Repeat. Media glyphs are never mirrored in Arabic. */
function PlaybackGlyph({ playback }: { playback: Playback }) {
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

/** The story's video, played from memory: the API gives it only with the token. */
function useStoryVideo(childId: string, storyId: string) {
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let here = true;
    let made: string | undefined;
    const load = async () => {
      const session = getSession();
      if (session.status !== "signed-in") return;
      const result = await getStoryVideo(session.token, childId, storyId);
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
  }, [childId, storyId, attempt]);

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
