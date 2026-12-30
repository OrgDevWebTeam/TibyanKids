import {
  type ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import rocketUrl from "@/assets/home/rocket.webp";
import type { Pet } from "@/features/child/utils/pet-choice";
import "@/features/child/styles/welcome.css";
import { useI18n } from "@/shared/i18n/locale-data";
import {
  HOME_PLANETS,
  type HomePlanet,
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
  parkPoint,
  placeOf,
  standardEasing,
  tripEasing,
  tripMs,
} from "@/features/child/utils/journey";
import type { PlanetProgress } from "@/features/child/utils/planet-progress";
import "./space-home.css";
import { FlightLines, PlanetStops, type Trip } from "./space-planets";

// The Space home of ages 6–8: a map that scrolls sideways. A tap on a planet sends the rocket there.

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

/** Listens for a change of the screen's size. */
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
  /** What opens a planet when the child taps the one the rocket is by: undefined with no screen yet. */
  openPlanet?: (planet: HomePlanet) => (() => void) | undefined;
};

/** The planets in a long sky, for the youngest children. */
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

  // The planets are drawn at the "Revised home" desktop size (a 156px box) and scaled to the map: a little
  // larger in their orbits than the frames' 0.8, and still clear of the parked rocket.
  const planetScale = String(0.9 * map.k);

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
            <FlightLines map={map} rtl={rtl} trip={trip} route={route} />

            <PlanetStops
              map={map}
              trip={trip}
              orbiting={orbiting}
              home={home}
              progress={progress}
              rtl={rtl}
              across={across}
              planetScale={planetScale}
              words={words}
              progressId={progressId}
              choose={choose}
            />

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
