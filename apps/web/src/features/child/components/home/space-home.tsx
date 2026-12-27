import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import rocketUrl from "@/assets/home/rocket.webp";
import { type Pet } from "@/features/child/utils/pet-choice";
import { PlanetArt } from "@/features/child/components/placement/planet-art";
import "@/features/child/styles/welcome.css";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  HOME_PLANETS,
  type HomePlanet,
  PLANET_COLOR,
  homePlanet,
  setHomePlanet,
} from "@/features/child/utils/home-world";
import { HomeBottom, HomeSky, MissionsPopup, type TodaysCount } from "./home-parts";
import {
  FRAME_HEIGHT,
  MAPS,
  type MapSize,
  fitMap,
  loopLength,
  mainLine,
  orbitOf,
  parkPoint,
  placeOf,
  planetPoint,
  standardEasing,
  tripEasing,
  tripMs,
  tripPath,
} from "@/features/child/utils/journey";
import { type PlanetProgress } from "@/features/child/utils/planet-progress";
import "./space-home.css";

// The Space home of ages 6–8 (Figma "Child World · 6–8", sections "9· Space home · Journey map" and "9b· …
// tap a planet → rocket travels on the main line, orbits once, parks"), in Phone landscape
// (844×390), Tablet (1024×768) and Desktop (1440×1024), English and Arabic: the five planets on a
// map that scrolls sideways (journey.ts), each with its dashed orbit line, the main journey line
// through the orbits' bottom points, and the rocket parked on its planet's bottom point. The pet
// in its ship sits at the bottom start and the missions button at the bottom end, which opens
// today's missions in a pop-up (section "6 · Mission flow", step 1). In Arabic the map is
// mirrored and starts at its right end.
//
// A tap on another planet: the rocket travels on the main line to it, goes once round its orbit
// and parks at the bottom point, its nose along the way (3.74s to the next planet, 0.9s more for
// each one on the way, as the 9b prototype plays it; with reduced motion it fades there). The map
// follows the rocket. The planet the rocket is by shows "Selected" (dashed ring, glow, filled
// tag), from the moment the rocket reaches its orbit; Arabic and Quran grow then, as the frames draw them. The others rest as
// "Not started", "In progress" (an arc and the percentage) or "Completed" (the full ring), by the
// planets' progress (planet-progress.ts: Arabic and Quran so far). The rocket's planet and the first visit's greeting are kept on this device (home-world). The pet meals
// of the frames come with their API.

/**
 * Every planet grows when the rocket is there: from 124.8px to 149.76 in the frames, and these two
 * to 153.6. With a progress ring it is 142.27px.
 */
const GROWS: ReadonlySet<HomePlanet> = new Set(["arabic", "quran"]);

/** The last part of a trip: the parked rocket turns nose up. */
const SETTLE_MS = 400;

const SIZE_QUERIES = {
  desktop: "(min-width: 1280px) and (min-height: 501px)",
  tablet: "(min-width: 768px) and (min-height: 501px)",
};

/** The screen's size and how much smaller than its frame it is ("desktop:0.750"). */
function screenKey(): string {
  let size: MapSize = "phone";
  if (matchMedia(SIZE_QUERIES.desktop).matches) size = "desktop";
  else if (matchMedia(SIZE_QUERIES.tablet).matches) size = "tablet";
  const fit = Math.min(1, window.innerHeight / FRAME_HEIGHT[size]);
  return `${size}:${fit.toFixed(3)}`;
}

function onScreenChange(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}

/** The journey map for this screen: its frame's, smaller on a screen shorter than the frame. */
function useJourneyMap() {
  const key = useSyncExternalStore(onScreenChange, screenKey);
  const [size, fit] = key.split(":") as [MapSize, string];
  return fitMap(MAPS[size], Number(fit));
}

type SpaceHomeProps = TodaysCount & {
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
  /**
   * What opens a planet when the child taps the one the rocket is parked by: undefined for a
   * planet with no screen yet. The design has no frame for this tap (noted for Ola).
   */
  openPlanet?: (planet: HomePlanet) => (() => void) | undefined;
};

type Trip = { from: number; to: number };

export function SpaceHome({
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
  openPlanet,
}: SpaceHomeProps) {
  const progressId = useId();
  const { dict, locale } = useI18n();
  const t = dict.spaceHome;
  const rtl = locale === "ar";
  // The map has the Manners words in its own order, on a curve; the Story planet has none.
  const words = { ...dict.placement.welcome.words, manners: t.mannersWords, story: undefined };
  const map = useJourneyMap();
  const [home, setHome] = useState<HomePlanet>(() => homePlanet(childId));
  const [trip, setTrip] = useState<Trip>();
  // The rocket is on the new planet's orbit: it lights up already.
  const [orbiting, setOrbiting] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const rocket = useRef<HTMLImageElement>(null);
  const route = useRef<SVGPathElement>(null);
  const popup = useRef<HTMLDialogElement>(null);

  // A point of the map on screen: the map is mirrored in Arabic.
  const across = (x: number) => (rtl ? map.width - x : x);
  const park = parkPoint(map, placeOf(home));
  const parked = `translate(${across(park.x)}px, ${park.y}px) translate(-50%, -50%)`;

  function choose(planet: HomePlanet) {
    if (trip) return;
    // The rocket is already there: the planet opens.
    if (planet === home) {
      openPlanet?.(planet)?.();
      return;
    }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      land(planet);
      return;
    }
    setTrip({ from: placeOf(home), to: placeOf(planet) });
  }

  function land(planet: HomePlanet) {
    setTrip(undefined);
    setOrbiting(false);
    setHome(planet);
    setHomePlanet(childId, planet);
  }

  // The map opens on the rocket's planet (the first one at first).
  useLayoutEffect(() => {
    scroller.current
      ?.querySelector(`[data-planet="${home}"] .cw-journey-hit`)
      ?.scrollIntoView({ block: "nearest", inline: "center" });
    // Only when the map is drawn anew, not after a trip (the map followed the rocket).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, rtl]);

  // The trip: the rocket follows the route, its nose along it, and the map keeps it in sight.
  // At the end it turns nose up.
  useEffect(() => {
    if (!trip) return;
    const path = route.current;
    const flyer = rocket.current;
    const view = scroller.current;
    const to = HOME_PLANETS[trip.to]!;
    if (!path || !flyer || !view) {
      land(to);
      return;
    }
    const length = path.getTotalLength();
    const orbitStart = length - loopLength(map, trip.to);
    const travel = tripMs(trip.from, trip.to) - SETTLE_MS;
    const margin = 120 * map.k;
    let frame = 0;
    let begin: number | undefined;
    let angle = 0;
    const step = (now: number) => {
      begin ??= now;
      const time = now - begin;
      const progress = Math.min(1, time / travel);
      const at = length * tripEasing(progress);
      if (at >= orbitStart) setOrbiting(true);
      const point = path.getPointAtLength(at);
      if (progress < 1) {
        const ahead = path.getPointAtLength(Math.min(length, at + 1));
        const behind = path.getPointAtLength(Math.max(0, at - 1));
        const dx = (ahead.x - behind.x) * (rtl ? -1 : 1);
        angle = (Math.atan2(ahead.y - behind.y, dx) * 180) / Math.PI + 90;
      }
      // Nose up again, the short way round.
      const settle = Math.min(1, Math.max(0, (time - travel) / SETTLE_MS));
      const turn = (((angle % 360) + 540) % 360) - 180;
      const shown = turn * (1 - standardEasing(settle));
      flyer.style.transform = `translate(${across(point.x)}px, ${point.y}px) translate(-50%, -50%) rotate(${shown}deg)`;
      const box = view.getBoundingClientRect();
      const self = flyer.getBoundingClientRect();
      if (self.left < box.left + margin) view.scrollLeft -= box.left + margin - self.left;
      else if (self.right > box.right - margin) view.scrollLeft += self.right - box.right + margin;
      if (settle < 1) frame = requestAnimationFrame(step);
      else land(to);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
    // land only changes state; the map is drawn anew only on a resize.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trip]);

  // The planets are drawn at the "Revised home" desktop size (a 156px box) and scaled to the map.
  const planetScale = String(0.8 * map.k);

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
      <HomeSky />
      <div
        ref={scroller}
        className="cw-journey"
        onWheel={(event) => {
          // A mouse wheel moves the map sideways.
          if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
            event.currentTarget.scrollLeft += rtl ? -event.deltaY : event.deltaY;
          }
        }}
      >
        <div className="cw-journey-track" style={{ width: map.width }}>
          <div
            className="cw-journey-map"
            style={{
              width: map.width,
              height: map.height,
              top: `calc(50% - ${map.height / 2 - map.shift}px)`,
            }}
          >
            <svg
              className="cw-journey-lines"
              viewBox={`0 0 ${map.width} ${map.height}`}
              style={{
                strokeWidth: map.stroke,
                strokeDasharray: map.dash.join(" "),
                transform: rtl ? "scaleX(-1)" : undefined,
              }}
              aria-hidden="true"
            >
              {HOME_PLANETS.map((planet, index) => {
                const orbit = orbitOf(map, index);
                return (
                  <ellipse key={planet} cx={orbit.cx} cy={orbit.cy} rx={orbit.rx} ry={orbit.ry} />
                );
              })}
              <path d={mainLine(map)} />
              {trip && (
                <path
                  ref={route}
                  className="cw-journey-route"
                  d={tripPath(map, trip.from, trip.to)}
                />
              )}
            </svg>

            <ul aria-label={t.planetsLabel} className="contents">
              {HOME_PLANETS.map((planet, index) => {
                const point = planetPoint(map, index);
                const here = trip ? orbiting && index === trip.to : home === planet;
                const grows = GROWS.has(planet);
                const ring = grows ? 192 : 187.2;
                const percent = here ? undefined : progress[planet];
                return (
                  <li
                    key={planet}
                    data-planet={planet}
                    data-here={here || undefined}
                    data-grows={grows || undefined}
                    data-progress={percent}
                    data-rtl={rtl || undefined}
                    className="cw-journey-planet"
                    style={
                      {
                        left: across(point.x),
                        top: point.y,
                        scale: planetScale,
                        "--color": PLANET_COLOR[planet],
                        "--planet-scale": planetScale,
                      } as CSSProperties
                    }
                  >
                    {here && (
                      <>
                        <span aria-hidden="true" className="cw-journey-glow" />
                        <svg
                          aria-hidden="true"
                          className="cw-journey-ring"
                          width={ring}
                          height={ring}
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
                      aria-describedby={
                        percent === undefined ? undefined : `${progressId}-${planet}`
                      }
                      aria-current={home === planet ? "location" : undefined}
                      aria-disabled={trip ? true : undefined}
                      onClick={() => choose(planet)}
                    />
                  </li>
                );
              })}
            </ul>

            <img
              // A new rocket by each planet, so it fades in there with reduced motion.
              key={home}
              ref={rocket}
              src={rocketUrl}
              alt=""
              className="cw-journey-rocket"
              style={{
                width: 39.38 * map.rocket,
                height: 76.8 * map.rocket,
                transform: parked,
              }}
            />
          </div>
        </div>
      </div>

      {bar}

      <MissionsPopup ref={popup} count={count} flow={flow} bar={bar}>
        {missions}
      </MissionsPopup>
    </main>
  );
}

/**
 * A resting planet's progress: "In progress" is an arc in the planet's colour, clockwise from the top
 * of a glass track, with the percentage above it; "Completed" is the full ring alone.
 */
export function ProgressRing({ percent }: { percent: number }) {
  // 142.27px in the frames, at 80% of these units.
  const size = 177.84;
  const stroke = 5.125;
  const label = `${percent}%`;
  const circle = { cx: size / 2, cy: size / 2, r: (size - stroke) / 2, strokeWidth: stroke };
  return (
    <>
      <svg
        aria-hidden="true"
        className="cw-journey-progress"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
      >
        {percent < 100 && <circle {...circle} className="cw-journey-progress-track" />}
        <circle
          {...circle}
          pathLength={100}
          strokeDasharray={percent < 100 ? `${percent} 100` : undefined}
        />
      </svg>
      {percent < 100 && (
        <span
          aria-hidden="true"
          dir="ltr"
          className="cw-journey-percent"
          style={{ top: -size / 2 }}
        >
          {label}
        </span>
      )}
    </>
  );
}
