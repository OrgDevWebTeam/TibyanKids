import { Button, buttonClasses } from "@tibyan/ui";
import { type Ref, type RefObject, useId } from "react";
import { Link, useNavigate } from "react-router";
import { PET_SHIP_ART, type Pet } from "@/features/child/utils/pet-choice";
import {
  RevealSparkles,
  RevealTrails,
  XpBadge,
} from "@/features/child/components/placement/level-reveal";
import { PlanetArt } from "@/features/child/components/placement/planet-art";
import "@/features/child/styles/welcome.css";
import { formatNumber } from "@/shared/i18n/format";
import { useI18n } from "@/shared/i18n/locale-data";
import { HOME_PLANETS, setHomePlanet } from "@/features/child/utils/home-world";
import "@/features/child/styles/manners-planet.css";
import { type ProgressState } from "@/features/child/utils/manners-planet-state";
import { SpaceBackground } from "@/shared/components/space-background";
import { CheckGlyph } from "./story-icons";

// The Manners planet's cockpit parts (Figma "Child World · 6–8", section "13· Manners planet ·
// first visit · default · question · welcome back · leave · celebration (6–8)"): the mission
// progress, "Welcome back", the leave bubble and the celebration. The planets' lessons share them
// (planet-lesson.tsx); the Manners planet itself is manners-page.tsx.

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
  /** The dialog closed and the child stays. */
  onClose?: () => void;
};

/**
 * "Leave planet · bubble above pet": the scrim, and the pet asking in its bubble. "Stay here" (and
 * Escape) closes it; "Go home" goes to the Space home, and the journey is kept for next time.
 */
export function LeaveDialog({ dialogRef, pet, childName, title, words, onClose }: LeaveProps) {
  const { dict, locale } = useI18n();
  const m = dict.story.manners;
  const navigate = useNavigate();
  const titleId = useId();
  return (
    <dialog ref={dialogRef} aria-labelledby={titleId} className="mp-leave" onClose={onClose}>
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
  /** How the lesson went ("Correct ayat: 3 of 5"), under the title and in the pet's bubble. */
  summary?: string;
  /** In place of "Lesson complete!" (the Quran planet's "Today's lesson is done"). */
  title?: string;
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
  summary,
  title,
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
            {title ?? t.complete}
          </h1>
          {summary && <p className="mp-cel-summary">{summary}</p>}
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
          {summary ?? t.manners.excellent}
          <span aria-hidden="true" className="mp-bubble-tail" />
        </p>
      </div>
    </main>
  );
}
