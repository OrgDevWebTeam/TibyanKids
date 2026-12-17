import { AlertBanner, Button, buttonClasses } from "@tibyan/ui";
import { type Ref, type RefObject, useEffect, useId, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import planet6Url from "@/assets/child/planet6.webp";
import { PET_SHIP_ART, type Pet } from "@/features/pet/pet-choice";
import { RevealSparkles, RevealTrails, XpBadge } from "@/features/placement/level-reveal";
import { PlanetArt } from "@/features/placement/planet-art";
import "@/features/placement/welcome.css";
import { formatNumber } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import { HOME_PLANETS, setHomePlanet } from "@/pages/home/home-world";
import { JOURNEY_STEPS } from "@/features/story/journey-state";
import "./manners-planet.css";
import {
  type PlanetOpening,
  type ProgressState,
  localDay,
  planetOpening,
  progressStates,
  stoppedAtStep,
  takeDailyGreeting,
} from "@/features/story/manners-planet-state";
import { SpaceBackground } from "@/features/story/space-background";
import { type Challenge, type StoryJourney } from "@/features/story/story-api";
import { CheckGlyph, HouseGlyph, UsersGlyph } from "@/features/story/story-icons";
import { type Lesson } from "@/features/story/use-journey";
import { ChildLessonBubble, ChildLessonStatus } from "@/pages/child-lesson-bubble";
import { useChildLesson } from "@/pages/use-child-lesson";

// The Manners planet (Figma "Child World · 6–8", section "13· Manners planet · first visit ·
// default · question · welcome back · leave · celebration (6–8)"): a manners story's journey in
// the cockpit. The window shows the step, the console holds Home, CW/Mission progress (the
// journey's four steps) and the pet in its ship. The first visit of the day opens with the pet
// saying hi in the middle; coming back to a journey under way opens on "Welcome back"; Home asks
// before leaving; the end is the planet's celebration. The design's audio button and hints are
// left out (no sounds), and so is its XP (no API).

/** The pet says hi for 3s, docks in the console (700ms), and the step opens 0.8s after that. */
const DOCK_MS = 3000;
const OPEN_MS = 3800;
/** A tapped answer shows as picked for a moment before the journey moves on. */
const ANSWER_MS = 600;

type MannersPlanetProps = {
  childId: string;
  childName: string;
  pet: Pet;
  journey: StoryJourney;
  lesson: Lesson;
};

export function MannersPlanet({ childId, childName, pet, journey, lesson }: MannersPlanetProps) {
  const { dict, locale } = useI18n();
  const m = dict.story.manners;
  const { state, dispatch, headingRef } = lesson;
  const [opening, setOpening] = useState<PlanetOpening>(() =>
    planetOpening(state, () => takeDailyGreeting(childId, localDay(new Date()))),
  );
  const [docked, setDocked] = useState(opening !== "greeting");
  const firstOpening = useRef(opening);
  const leave = useRef<HTMLDialogElement>(null);
  const greetingId = useId();
  const reminder = useChildLesson();

  useEffect(() => {
    if (opening !== "greeting") return;
    const dock = setTimeout(() => setDocked(true), DOCK_MS);
    const open = setTimeout(() => setOpening("steps"), OPEN_MS);
    return () => {
      clearTimeout(dock);
      clearTimeout(open);
    };
  }, [opening]);

  // Leaving the greeting or "Welcome back" moves the focus to the step's heading.
  useEffect(() => {
    if (opening === "steps" && firstOpening.current !== "steps") headingRef.current?.focus();
  }, [opening, headingRef]);

  if (state.screen === "complete") {
    return <Celebration childId={childId} pet={pet} headingRef={headingRef} xp={state.xp} />;
  }

  const name = (text: string) => text.replace("{name}", childName);
  const stepLabels = JOURNEY_STEPS.map((step) => dict.story.steps[step]);

  return (
    <main className="mp-cockpit">
      <span aria-hidden="true" className="mp-side mp-side-start" />
      <span aria-hidden="true" className="mp-side mp-side-end" />

      <div className="mp-window">
        <SpaceBackground />
        <span aria-hidden="true" className="mp-streak mp-streak-1" />
        <span aria-hidden="true" className="mp-streak mp-streak-2" />
        <span aria-hidden="true" className="mp-streak mp-streak-3" />
        {opening === "welcome-back" && (
          <ResumeCard
            title={name(m.welcomeBack)}
            text={m.stoppedAt.replace("{step}", formatNumber(locale, stoppedAtStep(state.screen)))}
            progress={progressStates(state.screen, true)}
            labels={stepLabels}
            onContinue={() => setOpening("steps")}
            onStartOver={() => {
              dispatch({ type: "restart" });
              setOpening("steps");
            }}
          />
        )}
        {opening === "steps" && (
          <div className="mp-step">
            <WindowStep journey={journey} lesson={lesson} />
          </div>
        )}
      </div>

      <p className="mp-plate">
        <img src={planet6Url} alt="" width={36} height={36} />
        <bdi>{m.plate.replace("{title}", journey.title)}</bdi>
      </p>

      <div className="mp-console">
        <button type="button" className="mp-home" onClick={() => leave.current?.showModal()}>
          <HouseGlyph className="mp-home-glyph" />
          {m.home}
        </button>
        <MissionProgress
          states={progressStates(state.screen, opening !== "greeting")}
          labels={stepLabels}
        />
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
          <p className="mp-bubble-text">{m.letsStart}</p>
          <span aria-hidden="true" className="mp-bubble-tail" />
        </section>
      )}

      <ChildLessonStatus reminder={reminder} />
      {/* A lesson about to start: the pet says it once it is in its place. */}
      {docked && opening !== "greeting" && reminder?.speaking && (
        <ChildLessonBubble reminder={reminder} className="cw-lesson-cockpit" />
      )}

      <LeaveDialog dialogRef={leave} pet={pet} childName={childName} />
    </main>
  );
}

/** The step in the window: the question for the decision, the mission, or an empty window. */
function WindowStep({ journey, lesson }: { journey: StoryJourney; lesson: Lesson }) {
  const { dict } = useI18n();
  const t = dict.story;
  const { state, dispatch, headingRef, finishStory, mission } = lesson;
  const next = () => dispatch({ type: "next" });
  const answered = state.screen === "decision" && state.choice !== undefined;

  // There is no correct answer: the picked answer shows for a moment, then the journey moves on.
  useEffect(() => {
    if (!answered) return;
    const timer = setTimeout(() => dispatch({ type: "next" }), ANSWER_MS);
    return () => clearTimeout(timer);
  }, [answered, dispatch]);

  if (state.screen === "decision" && journey.challenge) {
    return (
      <Question
        challenge={journey.challenge}
        choice={state.choice}
        onAnswer={(choice) => dispatch({ type: "choose", choice })}
        headingRef={headingRef}
      />
    );
  }
  if (state.screen === "mission") {
    // "Do it later" also ends the lesson: the mission stays open for the grown-up to observe.
    return (
      <div className="mp-mission">
        <p className="mp-mission-chip">
          <HouseGlyph className="size-[18px] shrink-0 text-fun" />
          {t.missionAtHome}
        </p>
        <h1 ref={headingRef} tabIndex={-1} dir="auto" className="mp-mission-title">
          {mission.title}
        </h1>
        <p className="mp-mission-ask">
          <UsersGlyph className="size-5 shrink-0" />
          {t.askGrownUp}
        </p>
        <div className="mp-actions">
          <Button variant="fun" onClick={next}>
            {t.didIt}
          </Button>
          <Button variant="ghost" onClick={next}>
            {t.later}
          </Button>
        </div>
      </div>
    );
  }

  // "Default · no content yet": the story, the activity and a story without a decision have no
  // content from the API, so the window stays empty, with Next to move on.
  const activity = state.screen === "activity";
  return (
    <>
      <h1 ref={headingRef} tabIndex={-1} className="sr-only">
        {
          t.steps[
            state.screen === "activity"
              ? "activity"
              : state.screen === "decision"
                ? "decision"
                : "story"
          ]
        }
      </h1>
      <div className="mp-empty-actions">
        {activity && state.completeFailed && (
          <AlertBanner tone="danger">{t.saveFailed}</AlertBanner>
        )}
        <Button
          variant="fun"
          className="mp-next"
          loading={activity && state.completing}
          onClick={activity ? () => void finishStory() : next}
        >
          {t.next}
        </Button>
      </div>
    </>
  );
}

type QuestionProps = {
  challenge: Challenge;
  choice?: number;
  onAnswer: (choice: number) => void;
  headingRef: Ref<HTMLHeadingElement>;
};

/**
 * "Question · Q1": the prompt and its answers as Learning/Word tiles (the design has no Next or
 * Check here, so a tap answers). The API's options are the tiles' words.
 */
function Question({ challenge, choice, onAnswer, headingRef }: QuestionProps) {
  const promptId = useId();
  const picked = choice !== undefined;

  return (
    <div className="mp-question">
      <h1 ref={headingRef} tabIndex={-1} id={promptId} dir="auto" className="mp-prompt">
        {challenge.prompt}
      </h1>
      <div role="group" aria-labelledby={promptId} className="mp-answers">
        {challenge.options.map((option, index) => (
          <button
            key={index}
            type="button"
            aria-pressed={choice === index}
            disabled={picked && choice !== index}
            className="mp-answer"
            onClick={() => {
              if (!picked) onAnswer(index);
            }}
          >
            <bdi dir="auto" className="mp-answer-word">
              {option}
            </bdi>
          </button>
        ))}
      </div>
    </div>
  );
}

type ProgressProps = {
  states: ProgressState[];
  /** Each step's name, for screen readers. */
  labels: readonly string[];
  quiet?: boolean;
};

/** CW/Mission progress: the lesson's steps, numbered, the current one larger. */
export function MissionProgress({ states, labels, quiet = false }: ProgressProps) {
  const { dict, locale } = useI18n();
  const t = dict.story;
  const labelId = useId();
  return (
    <div className="mp-progress" aria-hidden={quiet || undefined}>
      <p id={labelId} className="mp-progress-label">
        {t.manners.progress}
      </p>
      <ol aria-labelledby={labelId} className="mp-progress-steps">
        {labels.map((label, index) => {
          const state = states[index] ?? "not-started";
          const status = state === "not-started" ? "next" : state;
          return (
            <li
              key={index}
              className={`mp-progress-step is-${state}`}
              aria-current={state === "current" ? "step" : undefined}
            >
              {state === "done" ? (
                <CheckGlyph className="mp-progress-check" />
              ) : (
                <span aria-hidden="true">{formatNumber(locale, index + 1)}</span>
              )}
              <span className="sr-only">{t.stepStatus[status].replace("{step}", label)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type ResumeProps = {
  title: string;
  text: string;
  progress: ProgressState[];
  labels: readonly string[];
  onContinue: () => void;
  onStartOver: () => void;
};

/** "Welcome back · Continue or Start over": the glass card in the window. */
export function ResumeCard({
  title,
  text,
  progress,
  labels,
  onContinue,
  onStartOver,
}: ResumeProps) {
  const { dict } = useI18n();
  const m = dict.story.manners;
  return (
    <div className="mp-resume">
      <h1 className="mp-resume-title">
        <bdi>{title}</bdi>
      </h1>
      <p className="mp-resume-text">{text}</p>
      <MissionProgress states={progress} labels={labels} quiet />
      <div className="mp-actions mp-resume-actions">
        <Button variant="fun" onClick={onContinue}>
          {m.continue}
        </Button>
        <Button variant="ghost" onClick={onStartOver}>
          {m.startOver}
        </Button>
      </div>
    </div>
  );
}

type LeaveProps = {
  dialogRef: RefObject<HTMLDialogElement | null>;
  pet: Pet;
  childName: string;
  /** The question, the Manners planet's by default (the Quran planet asks its own). */
  title?: string;
  /** The words under it and its two buttons, when a planet speaks to a boy or a girl. */
  words?: { leaveBody: string; stay: string; goHome: string };
};

/**
 * "Leave planet · bubble above pet": the scrim, and the pet asking in its bubble. "Stay here" (and
 * Escape) closes it; "Go home" goes to the Space home, and the journey is kept for next time.
 */
export function LeaveDialog({ dialogRef, pet, childName, title, words }: LeaveProps) {
  const { dict, locale } = useI18n();
  const m = dict.story.manners;
  const navigate = useNavigate();
  const titleId = useId();
  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className="mp-leave">
      <img className="mp-pet" src={PET_SHIP_ART[pet].quiet} alt="" width={256} height={256} />
      <div className="mp-bubble mp-leave-bubble">
        <h2 id={titleId} className="mp-bubble-title">
          {title ?? m.leaveTitle}
        </h2>
        <p className="mp-bubble-text">
          <bdi>{(words ?? m).leaveBody.replace("{name}", childName)}</bdi>
        </p>
        <div className="mp-actions mp-leave-actions">
          <Button onClick={() => dialogRef.current?.close()}>{(words ?? m).stay}</Button>
          <Button variant="secondary" onClick={() => void navigate(`/${locale}/today`)}>
            {(words ?? m).goHome}
          </Button>
        </div>
        <span aria-hidden="true" className="mp-bubble-tail" />
      </div>
    </dialog>
  );
}

type CelebrationProps = {
  childId: string;
  pet: Pet;
  headingRef?: Ref<HTMLHeadingElement>;
  /**
   * The planet celebrated: the Manners planet's coral, the Quran planet's violet (section 12),
   * the Arabic planet's yellow (section 7), the Faith planet's pink (section 8) or the Story
   * planet's green (section 11).
   */
  planet?: "manners" | "quran" | "arabic" | "faith" | "story";
  /** The XP the lesson gave, above the planet: no badge for 0. */
  xp?: number;
  /** Goes on on the same planet (the Quran planet's next session), before the next planet. */
  onContinue?: () => void;
  continueLabel?: string;
};

/**
 * "Celebration · Manners coral · reveal motion" (and section 12's "Quran violet"): the planet with
 * its words, "Lesson complete!", and the pet cheering. "Go to the next planet" parks the rocket by
 * the map's next planet.
 */
export function Celebration({
  childId,
  pet,
  headingRef,
  planet = "manners",
  xp = 0,
  onContinue,
  continueLabel,
}: CelebrationProps) {
  const { dict, locale } = useI18n();
  const t = dict.story;
  const navigate = useNavigate();
  const home = `/${locale}/today`;
  // After the map's last planet, its first one.
  const next = HOME_PLANETS[(HOME_PLANETS.indexOf(planet) + 1) % HOME_PLANETS.length];

  return (
    <main className={`mp-celebration is-${planet}`}>
      <SpaceBackground />
      <div className="mp-cel-group">
        {xp > 0 && <XpBadge xp={xp} />}
        <div aria-hidden="true" className="mp-cel-planet">
          <RevealTrails className="mp-cel-trails" />
          <span className="mp-cel-glow" />
          <span className="mp-cel-flash cw-reveal-flash" />
          <RevealSparkles className="mp-cel-sparkle" />
          <span className="mp-cel-origin">
            <PlanetArt
              planet={planet === "story" ? "future" : planet}
              words={planet === "story" ? undefined : dict.placement.welcome.words[planet]}
              rtl={locale === "ar"}
              glow="transparent"
            />
          </span>
        </div>
        <div className="mp-cel-copy">
          <h1 ref={headingRef} tabIndex={-1} className="mp-cel-title">
            {t.complete}
          </h1>
          <div className="mp-cel-actions">
            {onContinue && (
              <Button variant="fun" onClick={onContinue}>
                {continueLabel}
              </Button>
            )}
            <Button
              variant={onContinue ? "ghost" : "fun"}
              onClick={() => {
                if (next) setHomePlanet(childId, next);
                void navigate(home);
              }}
            >
              {t.manners.nextPlanet}
            </Button>
            <Link to={home} className={buttonClasses("ghost")}>
              {t.backToSpace}
            </Link>
          </div>
        </div>
      </div>
      <div className="mp-cel-pet">
        <img src={PET_SHIP_ART[pet].waving} alt="" width={256} height={256} />
        <p className="mp-bubble mp-cel-bubble">
          {t.manners.excellent}
          <span aria-hidden="true" className="mp-bubble-tail" />
        </p>
      </div>
    </main>
  );
}
