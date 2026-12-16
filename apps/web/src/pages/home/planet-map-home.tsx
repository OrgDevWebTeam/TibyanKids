import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import rocketUrl from "@/assets/home/rocket.webp";
import { type Pet } from "@/features/pet/pet-choice";
import { PlanetArt } from "@/features/placement/planet-art";
import { useI18n } from "@/i18n/locale-data";
import { HomeBottom, HomeSky, MissionsPopup, type TodaysCount } from "./home-parts";
import { HOME_PLANETS, type HomePlanet, PLANET_COLOR } from "./home-world";
import { ContinueCard, type PlanetStop } from "./orbit-home";
import { type PlanetProgress } from "./planet-progress";
import {
  EDGES,
  FRAME,
  LINE,
  RING_UNITS,
  ROCKET,
  SPOTS,
  type Size,
  type Spot,
  cardPlace,
  edgeLine,
} from "./planet-map";
import { ProgressRing } from "./space-home";
import "./orbit-home.css";
import "./planet-map-home.css";
import "./space-home.css";

// The Space home of ages 12–14 (Figma "Child World · 6–8", section "14· Space home 12–14 · planet
// map"), in Phone landscape (844×390), Tablet (1024×768) and Desktop (1440×1024), English and
// Arabic: the five planets still, as a constellation, a thin line between each two neighbours, and
// the rocket resting in the middle ("decorative", it does not travel). Each planet shows its
// progress ring and percentage (planet-progress.ts). The frame is drawn whole and centred, smaller
// on a smaller screen. In Arabic it is mirrored and the rocket leans the other way. The sky, the
// bottom bar and the missions pop-up are the map's (home-parts).
//
// The design has no frame for a tap on a planet: as on the 9–11 orbit, the planet is chosen (ring,
// glow, filled tag) and "Continue" opens beside it with its mission of today. Escape or a tap on
// the sky lets go of it.

/** Arabic and Quran grow when chosen, as on the journey map. */
const GROWS: ReadonlySet<HomePlanet> = new Set(["arabic", "quran"]);

const SIZE_QUERIES = {
  desktop: "(min-width: 1280px) and (min-height: 501px)",
  tablet: "(min-width: 768px) and (min-height: 501px)",
};

/** The screen's size and how much bigger or smaller than its frame it is ("desktop:0.938"). */
function screenKey(): string {
  let size: Size = "phone";
  if (matchMedia(SIZE_QUERIES.desktop).matches) size = "desktop";
  else if (matchMedia(SIZE_QUERIES.tablet).matches) size = "tablet";
  const frame = FRAME[size];
  const fit = Math.min(window.innerWidth / frame.width, window.innerHeight / frame.height);
  return `${size}:${fit.toFixed(3)}`;
}

function onScreenChange(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

function useFrame() {
  const key = useSyncExternalStore(onScreenChange, screenKey);
  const [size, fit] = key.split(":") as [Size, string];
  return { size, fit: Number(fit) };
}

type PlanetMapHomeProps = TodaysCount & {
  childId: string;
  childName: string;
  pet?: Pet;
  /** Days in a row; missing when the API did not say. */
  streak?: number;
  /** How much of each planet is done, for its ring. */
  progress: PlanetProgress;
  /** Today's missions, the body of the missions pop-up (its heading comes from here). */
  missions: ReactNode;
  /** What the pet says in place of its greeting: the lesson about to start. */
  reminder?: ReactNode;
  stopFor: (planet: HomePlanet) => PlanetStop;
};

export function PlanetMapHome({
  childId,
  childName,
  pet,
  streak,
  count,
  done,
  flow,
  progress,
  missions,
  reminder,
  stopFor,
}: PlanetMapHomeProps) {
  const progressId = useId();
  const cardId = useId();
  const { dict, locale } = useI18n();
  const t = dict.spaceHome;
  const rtl = locale === "ar";
  // The map has the Manners words in its own order, on a curve; the Story planet has none.
  const words = { ...dict.placement.welcome.words, manners: t.mannersWords, story: undefined };
  const { size, fit } = useFrame();
  const frame = FRAME[size];
  const line = LINE[size];
  const rocket = ROCKET[size];
  const [selected, setSelected] = useState<HomePlanet>();
  const stage = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDialogElement>(null);

  // The frame is drawn in English: Arabic mirrors it.
  const spotOf = useCallback(
    (planet: HomePlanet): Spot => {
      const spot = SPOTS[size][planet];
      return rtl ? { ...spot, x: frame.width - spot.x } : spot;
    },
    [size, rtl, frame.width],
  );

  const placeAt = useCallback(
    (card: HTMLDivElement) =>
      selected &&
      cardPlace(
        spotOf(selected),
        { width: card.offsetWidth, height: card.offsetHeight },
        size,
        rtl,
      ),
    [selected, spotOf, size, rtl],
  );

  // Escape lets go of the chosen planet, and focus goes back to it.
  useEffect(() => {
    if (!selected) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || popup.current?.open) return;
      const planet = selected;
      setSelected(undefined);
      stage.current?.querySelector<HTMLButtonElement>(`[data-planet="${planet}"] button`)?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [selected]);

  const bar = (
    <HomeBottom
      childId={childId}
      childName={childName}
      pet={pet}
      streak={streak}
      count={count}
      done={done}
      flow={flow}
      reminder={reminder}
      onMissions={() => popup.current?.showModal()}
    />
  );

  return (
    <main className="absolute inset-0">
      <h1 className="sr-only">{dict.screens.today}</h1>
      <HomeSky orbit />
      {/* A tap on the sky lets go of the chosen planet. */}
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div
        className="cw-map-sky"
        onClick={(event) => {
          if (event.target === event.currentTarget) setSelected(undefined);
        }}
      >
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
        <div
          ref={stage}
          className="cw-map-stage"
          style={{ width: frame.width, height: frame.height, scale: String(fit) }}
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelected(undefined);
          }}
        >
          <svg
            className="cw-map-lines"
            viewBox={`0 0 ${frame.width} ${frame.height}`}
            style={{ strokeWidth: line.stroke }}
            aria-hidden="true"
          >
            {EDGES.map(([from, to]) => (
              <line key={`${from}-${to}`} {...edgeLine(spotOf(from), spotOf(to), line.gap)} />
            ))}
          </svg>

          <img
            src={rocketUrl}
            alt=""
            className="cw-map-rocket"
            style={{
              left: rocket[locale].x,
              top: rocket[locale].y,
              width: rocket.width,
              height: rocket.height,
              rotate: rtl ? "-28deg" : "28deg",
            }}
          />

          <ul aria-label={t.planetsLabel} className="contents">
            {HOME_PLANETS.map((planet) => {
              const spot = spotOf(planet);
              const here = selected === planet;
              const percent = here ? undefined : progress[planet];
              const scale = String(spot.ring / RING_UNITS);
              return (
                <li
                  key={planet}
                  data-planet={planet}
                  data-here={here || undefined}
                  data-grows={GROWS.has(planet) || undefined}
                  data-progress={percent}
                  data-rtl={rtl || undefined}
                  className="cw-journey-planet"
                  style={
                    {
                      left: spot.x,
                      top: spot.y,
                      scale,
                      "--color": PLANET_COLOR[planet],
                      "--planet-scale": scale,
                    } as CSSProperties
                  }
                >
                  {here && (
                    <>
                      <span aria-hidden="true" className="cw-journey-glow" />
                      <svg
                        aria-hidden="true"
                        className="cw-journey-ring"
                        width={GROWS.has(planet) ? 192 : 187.2}
                        height={GROWS.has(planet) ? 192 : 187.2}
                        viewBox="0 0 156 156"
                      >
                        <circle cx={78} cy={78} r={75.75} />
                      </svg>
                    </>
                  )}
                  {percent !== undefined && <ProgressRing percent={percent} />}
                  <span aria-hidden="true" className="cw-journey-art">
                    <PlanetArt
                      planet={planet === "story" ? "future" : planet}
                      rtl={rtl}
                      glow={PLANET_COLOR[planet]}
                      words={words[planet]}
                      onMap={here ? "here" : percent === undefined ? "rest" : "ring"}
                    />
                  </span>
                  <span aria-hidden="true" className="cw-journey-tag">
                    <span className="cw-journey-dot" />
                    {t.planets[planet]}
                  </span>
                  {percent !== undefined && (
                    <span id={`${progressId}-${planet}`} hidden>
                      {t.planetProgress.replace("{percent}", `${percent}%`)}
                    </span>
                  )}
                  <button
                    type="button"
                    className="cw-journey-hit"
                    aria-label={t.planets[planet]}
                    aria-describedby={percent === undefined ? undefined : `${progressId}-${planet}`}
                    aria-expanded={here}
                    aria-controls={here ? cardId : undefined}
                    onClick={() => setSelected(here ? undefined : planet)}
                  />
                </li>
              );
            })}
          </ul>

          {selected && (
            <ContinueCard
              key={selected}
              id={cardId}
              planet={selected}
              stage={stage}
              rtl={rtl}
              stop={stopFor(selected)}
              placeAt={placeAt}
            />
          )}
        </div>
      </div>

      {bar}

      <MissionsPopup ref={popup} count={count} flow={flow} bar={bar}>
        {missions}
      </MissionsPopup>
    </main>
  );
}
