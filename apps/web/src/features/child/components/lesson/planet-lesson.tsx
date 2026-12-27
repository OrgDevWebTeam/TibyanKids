import { AlertBanner, Button } from "@tibyan/ui";
import { type ReactNode, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { type StepResult } from "@/features/child/api/arabic-api";
import { type LessonStep, serverLines } from "@/features/child/utils/arabic-lesson";
import { TraceLetter } from "@/features/child/components/arabic/trace-letter";
import { mutedChoice } from "@/shared/utils/saved-accounts";
import { type VoiceVersion, lineText, usePetVoice } from "@/features/child/utils/pet-voice";
import { PET_SHIP_ART, type Pet } from "@/features/child/utils/pet-choice";
import { localDay, takeDailyGreeting } from "@/features/child/utils/manners-planet-state";
import { SpaceBackground } from "@/shared/components/space-background";
import { HouseGlyph } from "./story-icons";
import { keepStoryPlace, storyPlace } from "@/features/child/utils/story-place";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { type ApiResult } from "@/shared/api/client";
import { getSession } from "@/shared/session/session-store";
import { type AnswerMark, AnswerTiles } from "@/features/child/components/arabic/answer-tiles";
import { AudioButton } from "@/features/child/components/arabic/audio-button";
import { ReadSentence } from "@/features/child/components/arabic/read-sentence";
import { ReadWord } from "@/features/child/components/arabic/read-word";
import {
  ChildLessonBubble,
  ChildLessonStatus,
} from "@/features/child/components/child-lesson-bubble";
import { useChildLesson } from "@/features/child/hooks/use-child-lesson";
import { LessonVideo, PlaybackGlyph, useContentVideo } from "./lesson-video";
import { useVideoView } from "./video-view";
import { LeaveDialog, MissionProgress, ResumeCard } from "./manners-planet";
import { LessonEnd } from "./planet-task";
import { PlanetClock, useStepDone } from "./planet-time";
import "@/features/child/styles/arabic-planet.css";

/** The pet says hi for 3s, docks in the console (700ms), and the step opens 0.8s after that. */
const DOCK_MS = 3000;
const OPEN_MS = 3800;
/** "Selected (0.6 s)", from the design's note. */
const SELECTED_MS = 600;
/** How long the pet praises before the next step. */
const PRAISE_MS = 1400;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type PlanetLessonProps = {
  planet: "arabic" | "faith" | "manners";
  childId: string;
  childName: string;
  girl: boolean;
  pet: Pet;
  /** The steps, and where to open: the step (from 0) and the XP it gave so far. */
  lesson: { steps: readonly LessonStep[]; step: number; xp: number };
  /** The planet's picture on its name plate. */
  art: string;
  /** The plate's words for a step ("Faith planet · Wudu’"). */
  plate: (step: LessonStep) => string;
  /** What the pet says first, and what "Home" asks, in the planet's own words. */
  words: { letsStart: string; leaveTitle: string };
  /** Sends a step to the API: the chosen answer, or none for a traced letter. */
  send: (
    step: LessonStep,
    choice: string | undefined,
    token: string,
    attemptId: string,
  ) => Promise<ApiResult<StepResult>>;
  /** Keeps the place on this device, or forgets it (undefined) once the lesson is finished. */
  keep: (place: { step: number; xp: number } | undefined) => void;
  /**
   * The lesson's video (Faith and Manners). It stops at each step that has a second in `stops`, goes
   * on after the right answer, and the other steps come once it has ended.
   */
  video?: {
    contentId: string;
    /** For each step, the second it is asked at; undefined comes after the video. */
    stops: readonly (number | undefined)[];
    /** The plate's words while there is no step. */
    plate: string;
    /** Saves a lesson that is only a video. */
    finish: (token: string) => Promise<ApiResult<{ xp: number }>>;
  };
  /** The lesson finished, for its own mission. */
  lessonId?: string;
  /**
   * The pet speaks (the Arabic planet): its lines in this version, and the welcome with the child's
   * name when the API made it. Without it the pet is quiet, as on the Faith planet.
   */
  voice?: { version: VoiceVersion; nameClip: Blob | null };
  /** "Next lesson" at the end: opens it. */
  onNext?: () => void;
};

/** What the pet says when a step opens; the step's sound plays after it. */
const STEP_LINES: Record<LessonStep["kind"], string> = {
  meet: "arabic-meet",
  question: "arabic-hear",
  trace: "arabic-trace",
  word: "arabic-spell",
  sentence: "arabic-sentence",
  meaning: "arabic-meaning",
};

/**
 * A planet's lesson in the cockpit of the Manners planet: the greeting or "Welcome back", its
 * steps one by one, then the celebration. The Arabic planet (section 7), the Faith planet
 * (section 8) and the Manners planet (section 13) share it, in their own colours.
 */
export function PlanetLesson({
  planet,
  childId,
  childName,
  girl,
  pet,
  lesson,
  art,
  plate,
  words: planetWords,
  send,
  keep,
  video,
  lessonId,
  voice,
  onNext,
}: PlanetLessonProps) {
  const { dict, locale } = useI18n();
  // The words every planet's lesson says.
  const t = dict.arabicPlanet;
  const m = dict.story.manners;
  // Arabic speaks to a girl or a boy.
  const words = girl ? { ...t, ...t.girl } : t;
  const name = (text: string) => text.replace("{name}", childName);

  const stepDone = useStepDone();
  const [index, setIndex] = useState(lesson.step);
  const [opening, setOpening] = useState<"welcome-back" | "greeting" | "steps">(() => {
    if (lesson.step > 0) return "welcome-back";
    return takeDailyGreeting(`${childId}:${planet}`, localDay(new Date())) ? "greeting" : "steps";
  });
  const [docked, setDocked] = useState(opening !== "greeting");
  const [firstOpening] = useState(opening);
  const [xp, setXp] = useState(lesson.xp);
  const [answer, setAnswer] = useState<{ id: string; mark: AnswerMark }>();
  const [traced, setTraced] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The step not saved yet and its id: sent again after a failure, it is still one step. */
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const alive = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const leave = useRef<HTMLDialogElement>(null);
  const greetingId = useId();
  const questionId = useId();
  const reminder = useChildLesson();
  const served = useMemo(() => serverLines(lesson.steps), [lesson.steps]);
  const { say, speaking } = usePetVoice(
    voice?.version ?? "en",
    !voice || mutedChoice(),
    voice?.nameClip ? { "welcome-name": voice.nameClip } : {},
    served,
  );
  /**
   * The step whose lines the pet has said: its sound may play. It names the step, so a new step is
   * never ready before its own lines are said (two voices at once).
   */
  const [readyStep, setReadyStep] = useState<number>();
  /** The step's sound is playing. */
  const [sounding, setSounding] = useState(false);
  /** The step's sound has played to its end once (or could not play). */
  const [heard, setHeard] = useState(false);
  /** What the pet said last while a word or a sentence is read: its bubble shows it. */
  const [said, setSaid] = useState<string[]>([]);
  const speak = useCallback(
    (keys: string[], then?: () => void) => {
      setSaid(keys);
      say(keys, then);
    },
    [say],
  );

  const player = useRef<HTMLVideoElement>(null);
  const film = useContentVideo(childId, video?.contentId);
  const stops = video?.stops ?? [];
  /** The video was watched to its end, or there is none. A step after the video says it was. */
  const [filmOver, setFilmOver] = useState(
    !video || (lesson.step > 0 && stops[lesson.step - 1] === undefined),
  );
  /** The video is stopped for the step. */
  const [asking, setAsking] = useState(false);
  const [filmPlaying, setFilmPlaying] = useState(false);
  const cockpit = useRef<HTMLElement>(null);
  const view = useVideoView(cockpit, filmPlaying);
  const [saveFailed, setSaveFailed] = useState(false);
  /** The child went Home while the video played: it goes on if they stay. */
  const resumes = useRef(false);
  /** Where the video opens. */
  const [filmStart, setFilmStart] = useState(() =>
    video ? storyPlace(childId, video.contentId) || (stops[lesson.step - 1] ?? 0) : 0,
  );
  /** The child is watching: no step shows. */
  const watching = !filmOver && !asking;
  const hasFilm = video !== undefined;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (opening !== "greeting") return;
    const dock = setTimeout(() => setDocked(true), DOCK_MS);
    const open = setTimeout(() => setOpening("steps"), OPEN_MS);
    return () => {
      clearTimeout(dock);
      clearTimeout(open);
    };
  }, [opening]);

  // The greeting, said once.
  useEffect(() => {
    if (opening === "greeting") {
      say([...(voice?.nameClip ? ["welcome-name"] : []), "arabic-lets-start"]);
    }
    // Only when the page opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A step opens: the pet says what to do, then the step's sound plays.
  const kind = lesson.steps[index]?.kind;
  useEffect(() => {
    if (opening !== "steps" || !kind) return;
    setReadyStep(undefined);
    setSaid(kind === "word" || kind === "sentence" ? [STEP_LINES[kind]] : []);
    say([STEP_LINES[kind]], () => setReadyStep(index));
  }, [opening, index, kind, say]);
  const ready = opening === "steps" && readyStep === index;

  // A new step, and leaving the greeting or "Welcome back", move the focus to the step's heading.
  useEffect(() => {
    if (watching) return;
    if (opening === "steps" && (hasFilm || index > 0 || firstOpening !== "steps")) {
      heading.current?.focus();
    }
  }, [opening, index, firstOpening, watching, hasFilm]);

  const step = lesson.steps[index];
  // A lesson that is only a video ends once it was saved (endFilm)
  if (!step && filmOver) {
    return (
      <LessonEnd
        childId={childId}
        pet={pet}
        planet={planet}
        xp={xp}
        lessonId={lessonId}
        {...(onNext ? { onContinue: onNext, continueLabel: t.nextLesson } : {})}
      />
    );
  }

  /** The video goes on, or it is over when it already reached its end. */
  const playOn = () => {
    const element = player.current;
    setAsking(false);
    if (!element || element.ended || element.currentTime >= element.duration - 0.1) {
      void endFilm();
      return;
    }
    element.play().catch(() => undefined);
  };

  /** The video has ended: the steps left come now. With no steps at all, the lesson is saved. */
  const endFilm = async () => {
    if (video) keepStoryPlace(childId, video.contentId, 0);
    if (video && lesson.steps.length === 0) {
      const session = getSession();
      if (session.status !== "signed-in") return;
      setSaveFailed(false);
      const result = await video.finish(session.token);
      if (!alive.current) return;
      if (!result.ok) {
        setSaveFailed(true);
        return;
      }
      setXp(result.data.xp);
    }
    setAsking(false);
    setFilmOver(true);
  };

  const onFilmTime = (seconds: number) => {
    if (!video || !watching) return;
    keepStoryPlace(childId, video.contentId, seconds);
    const stop = stops[index];
    if (stop === undefined || seconds < stop) return;
    player.current?.pause();
    setAsking(true);
  };

  const toggleFilm = () => {
    // Play during the hello starts the video at once
    setDocked(true);
    setOpening("steps");
    if (filmPlaying) player.current?.pause();
    else player.current?.play().catch(() => undefined);
  };

  /** Moves on, and keeps the place on this device; past the last step the lesson is finished. */
  const goTo = (next: number, total: number) => {
    const underWay = next > 0 && next < lesson.steps.length;
    keep(underWay ? { step: next, xp: total } : undefined);
    // Today's time is up: the place is kept, and the planet closes until tomorrow
    if (underWay && stepDone()) return;
    attempt.current = null;
    setAnswer(undefined);
    setTraced(false);
    setFailed(false);
    setSounding(false);
    setHeard(false);
    setXp(total);
    setIndex(next);
    if (!video) return;
    if (next === 0) {
      // Start over: the video too
      keepStoryPlace(childId, video.contentId, 0);
      setFilmStart(0);
      if (player.current) player.current.currentTime = 0;
      setAsking(false);
      setFilmOver(false);
      return;
    }
    const stop = stops[next];
    // Two questions at one moment follow each other; otherwise the video goes on
    if (!filmOver && !(stop !== undefined && stop <= (player.current?.currentTime ?? 0))) playOn();
  };

  /** Saves a step, for at least the time "Selected" shows; nothing when it failed. */
  const save = async (choice?: string): Promise<StepResult | undefined> => {
    const session = getSession();
    if (!step || session.status !== "signed-in") return undefined;
    setFailed(false);
    const key = choice ?? "";
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    const [result] = await Promise.all([
      send(step, choice, session.token, attempt.current.id),
      wait(SELECTED_MS),
    ]);
    if (!alive.current) return undefined;
    if (!result.ok) {
      setFailed(true);
      return undefined;
    }
    attempt.current = null;
    return result.data;
  };

  const praiseThenNext = async (earned: number) => {
    await wait(PRAISE_MS);
    if (alive.current) goTo(index + 1, xp + earned);
  };

  const choose = async (id: string) => {
    setAnswer({ id, mark: "selected" });
    const result = await save(id);
    if (!alive.current) return;
    if (!result) {
      setAnswer(undefined);
      return;
    }
    setAnswer({ id, mark: result.correct ? "correct" : "wrong" });
    say([result.correct ? praiseLine : "arabic-try-again"]);
    if (result.correct) await praiseThenNext(result.xp);
  };

  const finishTrace = async () => {
    setTraced(true);
    const result = await save();
    if (!result) return;
    say([praiseLine]);
    await praiseThenNext(result.xp);
  };

  // "Well done" and "You're amazing" take turns, as the two questions' frames do. Meeting a letter
  // asks nothing, so it is not counted.
  const asked = lesson.steps.slice(0, index).filter((item) => item.kind !== "meet").length;
  const praise = asked % 2 === 0 ? words.say.wellDone : words.say.amazing;
  const praiseLine = asked % 2 === 0 ? "arabic-well-done" : "arabic-amazing";
  let says: string | undefined;
  if (watching || !step) says = undefined;
  else if (opening === "steps" && (step.kind === "word" || step.kind === "sentence")) {
    const text = said.map((key) => lineText(voice?.version ?? "en", key)).filter(Boolean);
    says = text.length > 0 ? text.join(" ") : undefined;
  } else if (opening === "steps") {
    if (step.kind === "trace") says = traced && !failed ? praise : words.say.canDoIt;
    else if (answer?.mark === "correct") says = praise;
    else if (answer?.mark === "wrong") says = words.say.tryAgain;
  }
  let status = "";
  if (answer?.mark === "correct") status = t.correct;
  else if (answer?.mark === "wrong") status = words.wrong;

  const states = lesson.steps.map((_, at) => {
    if (opening === "greeting" || at > index) return "not-started";
    return at < index ? "done" : "current";
  });
  const labels = lesson.steps.map((item) => stepName(item, t));
  // Strict like the Quran planet: nothing can be tapped while the pet speaks or the step's sound
  // plays, and a step with a sound waits until it was heard once.
  const busy = !ready || speaking || sounding;
  const waitsForSound = step !== undefined && Boolean(stepSound(step)) && !heard;
  const sound = {
    start: ready,
    locked: speaking,
    onPlaying: setSounding,
    onHeard: () => setHeard(true),
  };

  return (
    <main
      ref={cockpit}
      {...view.pointer}
      // Cinema only while the video shows: the questions and steps keep the cockpit
      className={
        `mp-cockpit ap-cockpit is-${planet}` +
        (video && watching && opening === "steps" ? view.className : "")
      }
    >
      <span aria-hidden="true" className="mp-side mp-side-start" />
      <span aria-hidden="true" className="mp-side mp-side-end" />

      <div className="mp-window">
        <SpaceBackground />
        <PlanetClock />
        {video && (
          <>
            {watching && opening === "steps" && <h1 className="sr-only">{video.plate}</h1>}
            <LessonVideo
              playerRef={player}
              video={film}
              hidden={!watching || opening !== "steps"}
              start={filmStart}
              onTime={onFilmTime}
              onPlaying={setFilmPlaying}
              onEnded={() => void endFilm()}
              saveFailed={saveFailed}
              onSaveAgain={() => void endFilm()}
              onSkip={lesson.steps.length > 0 ? () => setFilmOver(true) : undefined}
              contentId={video.contentId}
              view={view}
            />
          </>
        )}
        {opening === "welcome-back" && (
          <ResumeCard
            title={name(m.welcomeBack)}
            text={m.stoppedAt.replace("{step}", formatNumber(locale, index + 1))}
            progress={states}
            labels={labels}
            onContinue={() => setOpening("steps")}
            onStartOver={() => {
              goTo(0, 0);
              setOpening("steps");
            }}
          />
        )}
        {opening === "steps" && step && !watching && (
          // Each step starts anew: its sound plays and its answers are shuffled.
          <div key={index} className="mp-step">
            {step.kind === "word" ? (
              <ReadWord
                childId={childId}
                word={step.word}
                ready={ready}
                speak={speak}
                onDone={(earned) => goTo(index + 1, xp + earned)}
                headingRef={heading}
                heading={words.readWord}
                recordLabel={words.recordWord}
              />
            ) : step.kind === "sentence" ? (
              <ReadSentence
                childId={childId}
                sentence={step.sentence}
                ready={ready}
                speaking={speaking}
                speak={speak}
                onDone={(earned) => goTo(index + 1, xp + earned)}
                headingRef={heading}
                readHeading={words.readSentence}
                recordLabel={words.recordWord}
              />
            ) : step.kind === "meet" ? (
              <div className="ap-lesson is-meet">
                <StepHeading audioUrl={stepSound(step)} {...sound}>
                  <h1 ref={heading} tabIndex={-1} className="ap-prompt">
                    {words.meet}
                  </h1>
                </StepHeading>
                <p className="ap-meet">
                  <span lang="ar" dir="rtl" className="ap-meet-letter">
                    {step.letter.letter}
                  </span>
                  <span className="ap-meet-name">{step.letter.name[locale]}</span>
                </p>
                <Button
                  variant="fun"
                  className="self-center"
                  disabled={busy || waitsForSound}
                  onClick={() => goTo(index + 1, xp)}
                >
                  {t.next}
                </Button>
              </div>
            ) : step.kind === "trace" ? (
              <div className="ap-lesson is-trace">
                <StepHeading audioUrl={stepSound(step)} {...sound}>
                  <h1 ref={heading} tabIndex={-1} className="ap-prompt">
                    {words.trace.replace("{letter}", step.letter.letter)}
                  </h1>
                </StepHeading>
                <TraceLetter
                  letter={step.letter.letter}
                  done={traced}
                  locked={busy}
                  onTraced={() => void finishTrace()}
                />
                {failed && (
                  // The letter stays traced: only the saving is tried again.
                  <div className="ap-failed">
                    <AlertBanner tone="danger">{dict.story.saveFailed}</AlertBanner>
                    <Button variant="fun" onClick={() => void finishTrace()}>
                      {t.again}
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <div className="ap-lesson">
                <StepHeading audioUrl={stepSound(step)} {...sound}>
                  <h1 ref={heading} tabIndex={-1} id={questionId} className="ap-prompt">
                    {step.kind === "question" ? (
                      step.question.prompt[locale]
                    ) : (
                      <>
                        {t.meaning}{" "}
                        <span lang="ar" dir="rtl" className="ap-word">
                          {step.item.word}
                        </span>
                      </>
                    )}
                  </h1>
                </StepHeading>
                <AnswerTiles
                  labelledBy={questionId}
                  choices={step.kind === "question" ? step.question.choices : step.item.choices}
                  answer={answer}
                  locked={busy || waitsForSound}
                  onAnswer={(id) => void choose(id)}
                />
                {failed && <AlertBanner tone="danger">{dict.story.saveFailed}</AlertBanner>}
              </div>
            )}
          </div>
        )}
      </div>

      <p className="mp-plate">
        <img src={art} alt="" width={36} height={36} />
        <bdi>{step ? plate(step) : video?.plate}</bdi>
      </p>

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

      <img
        className={docked ? "mp-pet" : "mp-pet is-centre"}
        src={docked ? PET_SHIP_ART[pet].quiet : PET_SHIP_ART[pet].waving}
        alt=""
        width={256}
        height={256}
      />
      {opening === "greeting" && (
        <section
          aria-labelledby={greetingId}
          className={docked ? "mp-bubble mp-greeting is-gone" : "mp-bubble mp-greeting"}
        >
          <h1 id={greetingId} className="mp-bubble-title">
            {name(m.hi)}
          </h1>
          <p className="mp-bubble-text">{planetWords.letsStart}</p>
          <span aria-hidden="true" className="mp-bubble-tail" />
        </section>
      )}
      {/* A lesson with the teacher about to start comes before the pet's cheers. */}
      {docked && opening !== "greeting" && reminder?.speaking ? (
        <ChildLessonBubble reminder={reminder} className="cw-lesson-cockpit" />
      ) : (
        says && (
          <p key={says} className="mp-bubble ap-say">
            <bdi>{name(says)}</bdi>
            <span aria-hidden="true" className="mp-bubble-tail" />
          </p>
        )
      )}
      <p role="status" className="sr-only">
        {status}
      </p>
      <ChildLessonStatus reminder={reminder} />

      <LeaveDialog
        dialogRef={leave}
        pet={pet}
        childName={childName}
        title={planetWords.leaveTitle}
        words={girl ? t.girl : undefined}
        onClose={() => {
          if (resumes.current) player.current?.play().catch(() => undefined);
          resumes.current = false;
        }}
      />
    </main>
  );
}

function stepName(step: LessonStep, t: ReturnType<typeof useI18n>["dict"]["arabicPlanet"]) {
  if (step.kind === "meet") return t.meetPanel.replace("{letter}", step.letter.letter);
  if (step.kind === "word") return t.readPanel.replace("{word}", step.word.word);
  if (step.kind === "sentence") return t.sentencePanel;
  if (step.kind === "question") return t.question;
  if (step.kind === "trace") return t.tracePanel.replace("{letter}", step.letter.letter);
  return t.meaning;
}

/** The sound a step plays after the pet: a letter's name then its sound, or the question's. */
function stepSound(step: LessonStep): string[] | undefined {
  let urls: (string | null | undefined)[] = [];
  if (step.kind === "meet") urls = [step.letter.nameAudioUrl, step.letter.audioUrl];
  else if (step.kind === "trace") urls = [step.letter.audioUrl];
  else if (step.kind === "question") urls = [step.question.audioUrl];
  else if (step.kind === "meaning") urls = [step.item.audioUrl];
  const found = urls.filter((url): url is string => Boolean(url));
  return found.length > 0 ? found : undefined;
}

type StepHeadingProps = {
  /** The step's sound, or sounds said one after the other; none for a step without. */
  audioUrl?: string[];
  /** The pet has spoken: the sound plays by itself. */
  start: boolean;
  /** The pet is speaking: Play waits. */
  locked: boolean;
  onPlaying: (playing: boolean) => void;
  onHeard: () => void;
  children: ReactNode;
};

/** The step's yellow sound button, when it has a sound, and its words. */
function StepHeading({ audioUrl, children, ...sound }: StepHeadingProps) {
  return (
    <div className="ap-heading">
      {audioUrl && <AudioButton src={audioUrl.length === 1 ? audioUrl[0]! : audioUrl} {...sound} />}
      {children}
    </div>
  );
}
