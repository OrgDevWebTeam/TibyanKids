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
import satelliteUrl from "@/assets/home/satellite.webp";
import { CloseIcon, ListChecksIcon } from "@/features/dashboard/dashboard-icons";
import { PET_SHIP_ART, type Pet } from "@/features/pet/pet-choice";
import { PlanetArt } from "@/features/placement/planet-art";
import "@/features/placement/welcome.css";
import { plural } from "@/i18n/format";
import { useI18n } from "@/i18n/locale-data";
import {
  HOME_PLANETS,
  type HomePlanet,
  PLANET_COLOR,
  homePlanet,
  setHomePlanet,
  takeFirstVisit,
} from "./home-world";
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
} from "./journey";
import "./space-home.css";

// The Space home (Figma "Child World · 6–8", sections "9· Space home · Journey map" and "9b· …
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
// tag), from the moment the rocket reaches its orbit; Arabic and Quran grow then, as the frames draw them. The others rest as "Not started":
// the In progress and Completed states need the planets' progress, which has no API yet. The
// rocket's planet and the first visit's greeting are kept on this device (home-world). The XP,
// level, bell, streak and pet meals of the frames come with their APIs.

/** The planets the frames draw bigger when the rocket is there (153.6px instead of 124.8). */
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

type SpaceHomeProps = {
  childId: string;
  childName: string;
  pet?: Pet;
  /** How many missions today has (the missions button's count). */
  count: number;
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
  count,
  missions,
  reminder,
  openPlanet,
}: SpaceHomeProps) {
  const { dict, locale } = useI18n();
  const t = dict.spaceHome;
  const rtl = locale === "ar";
  const words = dict.placement.welcome.words;
  const map = useJourneyMap();
  const [home, setHome] = useState<HomePlanet>(() => homePlanet(childId));
  const [trip, setTrip] = useState<Trip>();
  // The rocket is on the new planet's orbit: it lights up already.
  const [orbiting, setOrbiting] = useState(false);
  const [firstVisit] = useState(() => takeFirstVisit(childId));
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

  return (
    <main className="absolute inset-0">
      <h1 className="sr-only">{dict.screens.today}</h1>
      <div aria-hidden="true" className="cw-home-glow" />
      <img src={satelliteUrl} alt="" className="cw-home-satellite" />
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
                const ring = grows ? 192 : 156;
                return (
                  <li
                    key={planet}
                    data-planet={planet}
                    data-here={here || undefined}
                    data-grows={grows || undefined}
                    data-rtl={rtl || undefined}
                    className="cw-journey-planet"
                    style={
                      {
                        left: across(point.x),
                        top: point.y,
                        scale: planetScale,
                        "--color": PLANET_COLOR[planet],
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
                          viewBox={`0 0 ${ring} ${ring}`}
                        >
                          <circle cx={ring / 2} cy={ring / 2} r={ring / 2 - 2.25} />
                        </svg>
                      </>
                    )}
                    <span aria-hidden="true" className="cw-journey-art">
                      {planet === "story" ? (
                        // The Story planet's own art is not in the app yet: its green planet.
                        <PlanetArt planet="future" plain rtl={rtl} glow={PLANET_COLOR.story} />
                      ) : (
                        <PlanetArt
                          planet={planet}
                          rtl={rtl}
                          glow={PLANET_COLOR[planet]}
                          words={words[planet]}
                        />
                      )}
                    </span>
                    <span aria-hidden="true" className="cw-journey-tag">
                      <span className="cw-journey-dot" />
                      {t.planets[planet]}
                    </span>
                    <button
                      type="button"
                      className="cw-journey-hit"
                      aria-label={t.planets[planet]}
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

      <div className="cw-home-bottom">
        {pet ? (
          <div className="cw-home-pet">
            <img
              src={firstVisit || reminder ? PET_SHIP_ART[pet].waving : PET_SHIP_ART[pet].quiet}
              alt=""
              width={256}
              height={256}
            />
            {reminder}
            {firstVisit && !reminder && (
              <p className="cw-home-bubble">
                <bdi className="cw-home-bubble-body">{t.greeting.replace("{name}", childName)}</bdi>
                <span aria-hidden="true" className="cw-home-bubble-tail" />
              </p>
            )}
          </div>
        ) : (
          <span />
        )}
        <MissionsButton count={count} onOpen={() => popup.current?.showModal()} />
      </div>

      <MissionsPopup ref={popup} count={count}>
        {missions}
      </MissionsPopup>
    </main>
  );
}

const GLASS =
  "border border-[rgb(255_255_255/0.16)] bg-[rgb(255_255_255/0.03)] backdrop-blur-md text-[#f3f0ff]";
const FOCUS_RING =
  "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * "Missions": a glass pill (56 / 52 / 40px, in a 44px tap target on phones) with list-checks,
 * the word and the count on coral.
 */
function MissionsButton({ count, onOpen }: { count: number; onOpen: () => void }) {
  const { dict } = useI18n();
  const t = dict.spaceHome;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`grid h-11 place-items-center rounded-full tablet:h-[52px] desktop:h-14 ${FOCUS_RING}`}
    >
      <span
        className={`flex h-10 items-center gap-1.5 rounded-full ps-2.5 pe-3.5 text-[15px] leading-[22px] font-bold tablet:h-[52px] tablet:gap-2.5 tablet:ps-3.5 tablet:pe-[18px] tablet:text-base desktop:h-14 ${GLASS}`}
      >
        <ListChecksIcon className="size-5 shrink-0 rtl:-scale-x-100 tablet:size-6" />
        {t.missions}
        <span className="rounded-full bg-[#ff7a59] px-2 text-[13px] leading-[18px] text-[#1a0d05] tablet:px-2.5 tablet:py-0.5 tablet:text-sm tablet:leading-5">
          {count}
        </span>
      </span>
    </button>
  );
}

type MissionsPopupProps = {
  ref: React.Ref<HTMLDialogElement>;
  count: number;
  children: ReactNode;
};

/**
 * "Today's missions" (Figma section "6 · Mission flow", step 1, "Mission pop-up · centred
 * modal"), opened from the missions button: Glass/Child · Surface in the middle of the screen over
 * the scrim (#08051A at 60%), 404 / 420 / 480px wide, fading and scaling in (0.96 → 1, 240ms). The
 * title, how many missions there are, ✕, and the day's missions. Closed by ✕, Escape or a tap on
 * the scrim.
 */
function MissionsPopup({ ref, count, children }: MissionsPopupProps) {
  const { dict, locale } = useI18n();
  const t = dict.today;
  const titleId = useId();
  return (
    // A tap on the scrim lands on the dialog itself, outside its content.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
      className="cw-home-popup m-auto max-h-[calc(100dvh-16px)] w-[min(404px,calc(100%-32px))] flex-col gap-3 overflow-y-auto rounded-[32px] border border-[rgb(255_255_255/0.16)] bg-[rgb(30_22_69/0.96)] p-5 text-[#f3f0ff] backdrop-blur-xl backdrop:bg-[rgb(8_5_26/0.6)] open:flex tablet:w-[420px] tablet:gap-4 tablet:rounded-[36px] tablet:p-7 desktop:w-[480px]"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2
            id={titleId}
            className={`text-lg font-bold tablet:text-[32px] ${
              locale === "ar" ? "leading-7 tablet:leading-12" : "leading-6 tablet:leading-10"
            }`}
          >
            {t.missionsTitle}
          </h2>
          <p
            className={`text-[13px] font-medium text-[#a99bdb] tablet:text-base ${
              locale === "ar" ? "leading-5 tablet:leading-7" : "leading-[18px] tablet:leading-6"
            }`}
          >
            {count === 0 ? t.emptyTitle : plural(locale, count, t.missionCount)}
          </p>
        </div>
        <button
          type="button"
          aria-label={dict.childMode.close}
          onClick={(event) => event.currentTarget.closest("dialog")?.close()}
          className={`grid size-11 shrink-0 place-items-center rounded-full tablet:size-[52px] ${GLASS} ${FOCUS_RING}`}
        >
          <CloseIcon className="size-[22px] tablet:size-6" />
        </button>
      </div>
      {children}
    </dialog>
  );
}
