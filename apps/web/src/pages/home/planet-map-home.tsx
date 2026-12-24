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
import { fly } from "./flight";
import { HomeBottom, HomeSky, MissionsPopup, type TodaysCount } from "./home-parts";
import {
  HOME_PLANETS,
  type HomePlanet,
  PLANET_COLOR,
  lastPlanet,
  setHomePlanet,
} from "./home-world";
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
  mapFlight,
  parkSpot,
} from "./planet-map";
import { ProgressRing } from "./space-home";
import "./orbit-home.css";
import "./planet-map-home.css";
import "./space-home.css";

// The Space home of ages 12–14 (Figma "Child World · 6–8", section "14· Space home 12–14 · planet
// map"), in Phone landscape (844×390), Tablet (1024×768) and Desktop (1440×1024), English and
// Arabic: the five planets still, as a constellation, a thin line between each two neighbours, and
// the rocket resting in the middle until its first flight. Each planet shows its
// progress ring and percentage (planet-progress.ts). The frame is drawn whole and centred, smaller
// on a smaller screen. In Arabic it is mirrored and the rocket leans the other way. The sky, the
// bottom bar and the missions pop-up are the map's (home-parts).
//
// The design has no frame for a tap on a planet: as on the 9–11 orbit, the rocket flies there (1.6s
// along a dashed path, or a fade with reduced motion) and parks, the planet is chosen (ring, glow,
// filled tag) and "Continue" opens beside it with its mission of today. Escape or a tap on the sky
// lets go of it. The rocket stays by its planet for the next visit.

/** Arabic and Quran grow when chosen, as on the journey map. */
const GROWS: ReadonlySet<HomePlanet> = new Set(["arabic", "quran"]);

/** How the rocket leans before its first flight. */
const MIDDLE_LEAN = { en: 28, ar: -28 };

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
  /** The rocket's planet; none before its first flight, when it rests in the middle. */
  const [home, setHome] = useState(() => lastPlanet(childId));
  const [selected, setSelected] = useState<HomePlanet>();
  const [flyingTo, setFlyingTo] = useState<HomePlanet>();
  const flightLine = useRef<SVGPathElement>(null);
  const flyer = useRef<HTMLImageElement>(null);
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

  const parked = home ? parkSpot(home, spotOf(home), size) : rocket[locale];

  function choose(planet: HomePlanet) {
    if (flyingTo) return;
    if (planet === home || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      land(planet);
      return;
    }
    setSelected(undefined);
    setFlyingTo(planet);
  }

  function land(planet: HomePlanet) {
    setFlyingTo(undefined);
    setHome(planet);
    setHomePlanet(childId, planet);
    setSelected(planet);
  }

  useEffect(() => {
    if (!flyingTo || !flightLine.current || !flyer.current) return;
    const lean = home ? 0 : MIDDLE_LEAN[locale];
    return fly(flightLine.current, flyer.current, () => land(flyingTo), { angle: lean, scale: 1 });
    // land only changes state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flyingTo]);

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

          <ul aria-label={t.planetsLabel} className="contents">
            {HOME_PLANETS.map((planet) => {
              const spot = spotOf(planet);
              // The planet the rocket flies to lights up already, as on the orbit.
              const here = selected === planet || flyingTo === planet;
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
                    aria-expanded={selected === planet}
                    aria-controls={selected === planet ? cardId : undefined}
                    onClick={() => (selected === planet ? setSelected(undefined) : choose(planet))}
                  />
                </li>
              );
            })}
          </ul>

          {flyingTo ? (
            <>
              <svg className="cw-orbit-flight" aria-hidden="true">
                <path
                  ref={flightLine}
                  d={mapFlight(
                    parked,
                    parkSpot(flyingTo, spotOf(flyingTo), size),
                    [home, flyingTo],
                    size,
                  )}
                  stroke={home ? PLANET_COLOR[home] : "#a99bdb"}
                />
              </svg>
              <img
                ref={flyer}
                src={rocketUrl}
                alt=""
                className="cw-orbit-flying max-w-none"
                style={{ width: rocket.width, height: rocket.height }}
              />
            </>
          ) : (
            // A new rocket by each planet, so it fades in there with reduced motion.
            <span
              key={`rocket-${home ?? "middle"}`}
              aria-hidden="true"
              className="cw-map-rocket"
              data-parked={home}
              style={{
                left: parked.x,
                top: parked.y,
                width: rocket.width,
                height: rocket.height,
                rotate: home ? undefined : `${MIDDLE_LEAN[locale]}deg`,
              }}
            >
              <img src={rocketUrl} alt="" />
            </span>
          )}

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
